-- Migration 0002: Allow lender to remove flag & acknowledge payment, and track push dispatch

alter table public.notifications
  add column if not exists push_dispatched_at timestamptz;

-- Allow lender to transition flagged -> acknowledged while keeping payer payload immutable
create or replace function public.enforce_immutable_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  debt_lender uuid;
begin
  if new.id <> old.id
    or new.debt_id <> old.debt_id
    or new.submitted_by <> old.submitted_by
    or new.amount_paid <> old.amount_paid
    or new.payee_details <> old.payee_details
    or new.screenshot_path is distinct from old.screenshot_path
    or new.share_link is distinct from old.share_link
    or new.note is distinct from old.note
    or new.submitted_at <> old.submitted_at then
    raise exception 'Submitted payment proof form is strictly read-only.';
  end if;

  if old.status not in ('pending_acknowledgement', 'flagged') then
    raise exception 'Payment review has already been finalized.';
  end if;

  if old.status = 'flagged' and new.status <> 'acknowledged' then
    raise exception 'A flagged payment can only be resolved to acknowledged.';
  end if;

  if new.status not in ('acknowledged', 'flagged') then
    raise exception 'Invalid payment review transition.';
  end if;

  select lender_id into debt_lender
  from public.debts
  where id = old.debt_id;

  if caller_id is null or caller_id <> debt_lender then
    raise exception 'Only the lender can acknowledge or flag a payment.';
  end if;

  if new.status = 'flagged' and (new.lender_feedback is null or char_length(trim(new.lender_feedback)) < 3) then
    raise exception 'Provide feedback when flagging a payment.';
  end if;

  if old.status = 'flagged' and new.status = 'acknowledged' then
    new.lender_feedback := null;
  end if;

  new.reviewed_at := now();
  new.reviewed_by := caller_id;
  return new;
end;
$$;

-- Deduct debt balance when transitioning from pending_acknowledgement or flagged -> acknowledged
create or replace function public.apply_acknowledged_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status in ('pending_acknowledgement', 'flagged') and new.status = 'acknowledged' then
    update public.debts
    set acknowledged_amount = acknowledged_amount + new.amount_paid,
        status = case
          when (acknowledged_amount + new.amount_paid) >= total_amount then 'settled'
          else status
        end,
        settled_at = case
          when (acknowledged_amount + new.amount_paid) >= total_amount then now()
          else settled_at
        end
    where id = new.debt_id
      and (acknowledged_amount + new.amount_paid) <= total_amount;

    if not found then
      raise exception 'Acknowledging this payment would exceed total debt amount.';
    end if;
  end if;
  return new;
end;
$$;

-- Emit clear notification copy when flag is removed and payment is acknowledged
create or replace function public.notify_debt_and_payment_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  d_row record;
begin
  if tg_table_name = 'debts' then
    if tg_op = 'INSERT'
      or (tg_op = 'UPDATE' and old.status = 'declined' and new.status = 'pending')
      or (tg_op = 'UPDATE' and old.lender_id is null and new.lender_id is not null and new.status = 'pending') then
      if new.lender_id is not null then
        insert into public.notifications (user_id, debt_id, type, title, body)
        values (
          new.lender_id,
          new.id,
          'proposal_received',
          'New debt proposal',
          format('Debt "%s" (%s plan) for ₹%s needs your review.', new.title, new.plan_type, new.total_amount)
        );
      end if;
    elsif tg_op = 'UPDATE' and old.status <> new.status and new.status in ('active', 'declined') then
      insert into public.notifications (user_id, debt_id, type, title, body)
      values (
        new.borrower_id,
        new.id,
        case when new.status = 'active' then 'proposal_accepted' else 'proposal_declined' end,
        case when new.status = 'active' then 'Debt accepted' else 'Debt declined' end,
        case
          when new.status = 'active' then format('"%s" is now active and locked.', new.title)
          else format('"%s" was declined by the lender.', new.title)
        end
      );
    end if;
  elsif tg_table_name = 'payments' then
    select id, title, borrower_id, lender_id into d_row
    from public.debts
    where id = new.debt_id;

    if tg_op = 'INSERT' and d_row.lender_id is not null then
      insert into public.notifications (user_id, debt_id, payment_id, type, title, body)
      values (
        d_row.lender_id,
        d_row.id,
        new.id,
        'payment_submitted',
        'Payment proof uploaded',
        format('₹%s paid for "%s". Tap to review and acknowledge.', new.amount_paid, d_row.title)
      );
    elsif tg_op = 'UPDATE' and old.status <> new.status and new.status in ('acknowledged', 'flagged') then
      insert into public.notifications (user_id, debt_id, payment_id, type, title, body)
      values (
        d_row.borrower_id,
        d_row.id,
        new.id,
        case when new.status = 'acknowledged' then 'payment_acknowledged' else 'payment_flagged' end,
        case
          when old.status = 'flagged' and new.status = 'acknowledged' then 'Flag removed & payment acknowledged'
          when new.status = 'acknowledged' then 'Payment acknowledged'
          else 'Payment flagged'
        end,
        case
          when old.status = 'flagged' and new.status = 'acknowledged' then format('Lender removed the flag and confirmed ₹%s for "%s". Balance updated.', new.amount_paid, d_row.title)
          when new.status = 'acknowledged' then format('Lender confirmed ₹%s for "%s". Balance updated.', new.amount_paid, d_row.title)
          else format('Lender flagged ₹%s for "%s": %s', new.amount_paid, d_row.title, coalesce(new.lender_feedback, 'Check proof'))
        end
      );
    end if;
  end if;

  return new;
end;
$$;

-- Mark push_dispatched_at if pg_net + Vault dispatches push server-side
create or replace function public.dispatch_push_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  edge_url text;
  push_secret text;
begin
  if new.type = 'monthly_due' or new.push_dispatched_at is not null then
    return new;
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_net')
    and exists (select 1 from pg_namespace where nspname = 'vault') then
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url' limit 1$q$ into edge_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'push_function_secret' limit 1$q$ into push_secret;

    if edge_url is not null and push_secret is not null then
      update public.notifications
      set push_dispatched_at = now()
      where id = new.id and push_dispatched_at is null;

      perform net.http_post(
        url := rtrim(edge_url, '/') || '/functions/v1/send-push',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-push-secret', push_secret
        ),
        body := jsonb_build_object(
          'user_id', new.user_id,
          'title', new.title,
          'body', new.body,
          'url', '/'
        )
      );
    end if;
  end if;

  return new;
end;
$$;
