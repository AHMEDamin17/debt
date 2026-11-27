-- Debt Tracker Initial Schema, RLS, Immutability Triggers & Private Storage

create extension if not exists pgcrypto;

-- 1. Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Lock identity columns at privilege level as well as trigger level
revoke update on public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy profiles_update_self on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 2. Debts
create table public.debts (
  id uuid primary key default gen_random_uuid(),
  borrower_id uuid not null references public.profiles(id) on delete restrict,
  lender_id uuid references public.profiles(id) on delete restrict,
  lender_email text not null,
  title text not null check (char_length(trim(title)) between 2 and 120),
  notes text check (notes is null or char_length(notes) <= 500),
  currency text not null default 'INR' check (char_length(currency) = 3),
  total_amount numeric(12,2) not null check (total_amount > 0),
  acknowledged_amount numeric(12,2) not null default 0 check (acknowledged_amount >= 0),
  plan_type text not null check (plan_type in ('fixed', 'flexible')),
  fixed_amount numeric(12,2) check (fixed_amount is null or fixed_amount > 0),
  status text not null default 'pending' check (status in ('pending', 'declined', 'active', 'settled')),
  accepted_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  constraint debts_plan_consistency check (
    (plan_type = 'fixed' and fixed_amount is not null and fixed_amount <= total_amount)
    or (plan_type = 'flexible' and fixed_amount is null)
  ),
  constraint debts_acknowledged_cap check (acknowledged_amount <= total_amount),
  constraint debts_distinct_parties check (lender_id is null or lender_id <> borrower_id)
);

create index debts_borrower_id_idx on public.debts (borrower_id);
create index debts_lender_id_idx on public.debts (lender_id);
create index debts_lender_email_idx on public.debts (lower(lender_email));
create index debts_active_balance_idx on public.debts (status) where status = 'active';

alter table public.debts enable row level security;

-- Restrict profile reads to self or active/pending debt counterparties
create policy profiles_select_authenticated on public.profiles
  for select to authenticated
  using (
    (select auth.uid()) = id
    or exists (
      select 1 from public.debts d
      where (d.borrower_id = (select auth.uid()) and d.lender_id = profiles.id)
         or (d.lender_id = (select auth.uid()) and d.borrower_id = profiles.id)
    )
  );

create policy debts_select_party on public.debts
  for select to authenticated
  using (
    (select auth.uid()) = borrower_id
    or (select auth.uid()) = lender_id
  );

create policy debts_insert_borrower on public.debts
  for insert to authenticated
  with check (
    (select auth.uid()) = borrower_id
    and status = 'pending'
    and acknowledged_amount = 0
    and accepted_at is null and settled_at is null
  );

create policy debts_update_party on public.debts
  for update to authenticated
  using (
    (select auth.uid()) = borrower_id
    or (select auth.uid()) = lender_id
  )
  with check (
    (select auth.uid()) = borrower_id
    or (select auth.uid()) = lender_id
  );

-- 3. Payments (Strictly Immutable Proof Forms)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id) on delete restrict,
  submitted_by uuid not null references public.profiles(id) on delete restrict,
  amount_paid numeric(12,2) not null check (amount_paid > 0),
  payee_details jsonb not null,
  screenshot_path text,
  share_link text check (share_link is null or share_link ~* '^https://'),
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'pending_acknowledgement' check (status in ('pending_acknowledgement', 'acknowledged', 'flagged')),
  lender_feedback text check (lender_feedback is null or char_length(lender_feedback) <= 500),
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete restrict,
  constraint payments_proof_required check (screenshot_path is not null or share_link is not null)
);

create index payments_debt_id_idx on public.payments (debt_id, submitted_at desc);
create index payments_submitted_by_idx on public.payments (submitted_by);
create index payments_reviewed_by_idx on public.payments (reviewed_by);

alter table public.payments enable row level security;

create policy payments_select_party on public.payments
  for select to authenticated
  using (
    exists (
      select 1 from public.debts d
      where d.id = payments.debt_id
        and ((select auth.uid()) = d.borrower_id or (select auth.uid()) = d.lender_id)
    )
  );

create policy payments_insert_borrower on public.payments
  for insert to authenticated
  with check (
    (select auth.uid()) = submitted_by
    and status = 'pending_acknowledgement'
    and reviewed_at is null
    and reviewed_by is null
    and exists (
      select 1 from public.debts d
      where d.id = payments.debt_id
        and d.borrower_id = (select auth.uid())
        and d.status = 'active'
    )
  );

create policy payments_update_lender_only on public.payments
  for update to authenticated
  using (
    exists (
      select 1 from public.debts d
      where d.id = payments.debt_id
        and d.lender_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.debts d
      where d.id = payments.debt_id
        and d.lender_id = (select auth.uid())
    )
  );

-- 4. Notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  debt_id uuid references public.debts(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete cascade,
  type text not null check (type in (
    'proposal_received',
    'proposal_accepted',
    'proposal_declined',
    'monthly_due',
    'payment_submitted',
    'payment_acknowledged',
    'payment_flagged'
  )),
  billing_month text,
  title text not null,
  body text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_id_created_idx on public.notifications (user_id, created_at desc);
create index notifications_debt_id_idx on public.notifications (debt_id);
create index notifications_payment_id_idx on public.notifications (payment_id);
create unique index notifications_monthly_unique_idx
  on public.notifications (debt_id, billing_month)
  where type = 'monthly_due';

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy notifications_update_own on public.notifications
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter publication supabase_realtime add table public.notifications;

-- 5. Push Subscriptions
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy push_subscriptions_manage_own on public.push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  if caller_id is null then
    raise exception 'Authentication required.';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (caller_id, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = caller_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth;
end;
$$;

revoke execute on function public.upsert_push_subscription(text, text, text) from public, anon;
grant execute on function public.upsert_push_subscription(text, text, text) to authenticated;

-- 6. Functions & Triggers

-- Prevent authenticated users from changing profile id or email
create or replace function public.lock_profile_identity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.id <> old.id or lower(new.email) <> lower(old.email) then
    raise exception 'Profile identity fields cannot be modified.';
  end if;

  return new;
end;
$$;

create trigger trg_lock_profile_identity
  before update on public.profiles
  for each row execute function public.lock_profile_identity();

-- Auto-create profile and backfill any debts addressed to this user's email
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(new.email),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = coalesce(nullif(excluded.full_name, ''), public.profiles.full_name);

  update public.debts
  set lender_id = new.id
  where lender_id is null
    and lower(lender_email) = lower(new.email)
    and borrower_id <> new.id;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Resolve lender_id by lender_email before inserting or updating pending debt
create or replace function public.resolve_debt_lender()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  matched_lender uuid;
begin
  new.lender_email := lower(trim(new.lender_email));

  select id into matched_lender
  from public.profiles
  where lower(email) = new.lender_email
  limit 1;

  if matched_lender = new.borrower_id then
    raise exception 'Borrower and lender cannot be the same account.';
  end if;

  new.lender_id := matched_lender;
  return new;
end;
$$;

create trigger trg_01_resolve_debt_lender
  before insert or update of lender_email on public.debts
  for each row execute function public.resolve_debt_lender();

-- Enforce debt lock once accepted by lender
create or replace function public.lock_accepted_debt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
begin
  -- Allow atomic balance updates and signup lender_id backfill invoked by trusted triggers
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if old.status in ('active', 'settled') then
    raise exception 'Accepted debt terms are permanently locked.';
  end if;

  if caller_id = old.lender_id then
    if old.status <> 'pending' or new.status not in ('active', 'declined') then
      raise exception 'Lender can only accept or decline a pending debt proposal.';
    end if;
    if new.total_amount <> old.total_amount
      or new.currency <> old.currency
      or new.plan_type <> old.plan_type
      or new.fixed_amount is distinct from old.fixed_amount
      or new.borrower_id <> old.borrower_id
      or new.lender_id is distinct from old.lender_id
      or new.lender_email <> old.lender_email
      or new.title <> old.title
      or new.notes is distinct from old.notes
      or new.acknowledged_amount <> old.acknowledged_amount
      or new.settled_at is distinct from old.settled_at
      or new.created_at <> old.created_at then
      raise exception 'Lender cannot alter borrower debt proposal terms.';
    end if;
    if new.status = 'active' then
      new.accepted_at := now();
    else
      new.accepted_at := null;
    end if;
  elsif caller_id = old.borrower_id then
    if new.status not in ('pending', 'declined') then
      raise exception 'Borrower cannot directly activate or settle a debt.';
    end if;
    if new.acknowledged_amount <> old.acknowledged_amount
      or new.borrower_id <> old.borrower_id
      or new.accepted_at is distinct from old.accepted_at
      or new.settled_at is distinct from old.settled_at
      or new.created_at <> old.created_at
      or (new.lender_email = old.lender_email and new.lender_id is distinct from old.lender_id) then
      raise exception 'Unauthorized debt state modification.';
    end if;
  else
    raise exception 'Not authorized to modify this debt.';
  end if;

  return new;
end;
$$;

create trigger trg_02_lock_accepted_debt
  before update on public.debts
  for each row execute function public.lock_accepted_debt();

-- Prevent stacked pending payments from exceeding total remaining balance
create or replace function public.validate_payment_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  d_record record;
  pending_total numeric(12,2);
begin
  select id, total_amount, acknowledged_amount, status, borrower_id
  into d_record
  from public.debts
  where id = new.debt_id
  for update;

  if not found or d_record.status <> 'active' then
    raise exception 'Payments can only be submitted on active debts.';
  end if;

  if d_record.borrower_id <> new.submitted_by then
    raise exception 'Only the borrower can submit a payment proof.';
  end if;

  select coalesce(sum(amount_paid), 0)
  into pending_total
  from public.payments
  where debt_id = new.debt_id
    and status = 'pending_acknowledgement';

  if (d_record.acknowledged_amount + pending_total + new.amount_paid) > d_record.total_amount then
    raise exception 'Payment exceeds remaining unsubmitted debt balance.';
  end if;

  return new;
end;
$$;

create trigger trg_validate_payment_insert
  before insert on public.payments
  for each row execute function public.validate_payment_insert();

-- Enforce immutable paid form payload; allow lender to acknowledge or flag only once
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

  if old.status <> 'pending_acknowledgement' then
    raise exception 'Payment review has already been finalized.';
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

  new.reviewed_at := now();
  new.reviewed_by := caller_id;
  return new;
end;
$$;

create trigger trg_enforce_immutable_payment
  before update on public.payments
  for each row execute function public.enforce_immutable_payment();

-- Deduct debt balance only after lender acknowledgement
create or replace function public.apply_acknowledged_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'pending_acknowledgement' and new.status = 'acknowledged' then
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

create trigger trg_apply_acknowledged_payment
  after update on public.payments
  for each row execute function public.apply_acknowledged_payment();

-- Generate in-app notifications automatically on debt & payment transitions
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
        case when new.status = 'acknowledged' then 'Payment acknowledged' else 'Payment flagged' end,
        case
          when new.status = 'acknowledged' then format('Lender confirmed ₹%s for "%s". Balance updated.', new.amount_paid, d_row.title)
          else format('Lender flagged ₹%s for "%s": %s', new.amount_paid, d_row.title, coalesce(new.lender_feedback, 'Check proof'))
        end
      );
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_notify_debts
  after insert or update on public.debts
  for each row execute function public.notify_debt_and_payment_events();

create trigger trg_notify_payments
  after insert or update on public.payments
  for each row execute function public.notify_debt_and_payment_events();

-- Dispatch Web Push asynchronously via pg_net + Vault secrets (when configured)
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
  if new.type = 'monthly_due' then
    return new;
  end if;

  if exists (select 1 from pg_extension where extname = 'pg_net')
    and exists (select 1 from pg_namespace where nspname = 'vault') then
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url' limit 1$q$ into edge_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'push_function_secret' limit 1$q$ into push_secret;

    if edge_url is not null and push_secret is not null then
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

create trigger trg_dispatch_push
  after insert on public.notifications
  for each row execute function public.dispatch_push_notification();

-- 7. Private Storage Bucket for Payment Proof Screenshots
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  5242880,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp'];

create policy payment_proofs_insert_borrower on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'payment-proofs'
    and exists (
      select 1 from public.debts d
      where d.id::text = (storage.foldername(name))[1]
        and d.borrower_id = (select auth.uid())
        and d.status = 'active'
    )
  );

create policy payment_proofs_select_party on storage.objects
  for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and exists (
      select 1 from public.debts d
      where d.id::text = (storage.foldername(name))[1]
        and ((select auth.uid()) = d.borrower_id or (select auth.uid()) = d.lender_id)
    )
  );
