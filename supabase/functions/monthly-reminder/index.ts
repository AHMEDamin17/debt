import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  buildMonthlyReminderPayloads,
  insertMonthlyRemindersIdempotently,
  type ActiveDebtDigest,
} from './logic.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const cronSecret = Deno.env.get('CRON_SECRET') ?? '';
const pushSecret = Deno.env.get('PUSH_FUNCTION_SECRET') ?? '';

Deno.serve(async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const incoming = req.headers.get('x-cron-secret');
  if (!cronSecret || incoming !== cronSecret) {
    return new Response('Unauthorized', { status: 401 });
  }

  const now = new Date();
  const billingMonth = `${now.getUTCFullYear()}-${String(
    now.getUTCMonth() + 1
  ).padStart(2, '0')}`;

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const { data: activeDebts, error: debtsError } = await supabase
    .from('debts')
    .select(
      'id, borrower_id, title, currency, total_amount, acknowledged_amount, plan_type, fixed_amount, status'
    )
    .eq('status', 'active');

  if (debtsError) {
    return new Response('Failed to query debts', { status: 500 });
  }

  const { data: existingRows, error: existingError } = await supabase
    .from('notifications')
    .select('debt_id')
    .eq('type', 'monthly_due')
    .eq('billing_month', billingMonth);

  if (existingError) {
    return new Response('Failed to query existing reminders', { status: 500 });
  }

  const alreadyNotified = new Set(
    (existingRows ?? [])
      .map((r) => r.debt_id as string | null)
      .filter((id): id is string => Boolean(id))
  );

  const normalizedDebts: ActiveDebtDigest[] = (activeDebts ?? []).map((d) => ({
    id: String(d.id),
    borrower_id: String(d.borrower_id),
    title: String(d.title),
    currency: String(d.currency),
    total_amount: Number(d.total_amount),
    acknowledged_amount: Number(d.acknowledged_amount),
    plan_type: d.plan_type as 'fixed' | 'flexible',
    fixed_amount: d.fixed_amount === null ? null : Number(d.fixed_amount),
    status: d.status as ActiveDebtDigest['status'],
  }));

  const candidates = buildMonthlyReminderPayloads(
    normalizedDebts,
    billingMonth,
    alreadyNotified
  );

  let insertedRows;
  try {
    insertedRows = await insertMonthlyRemindersIdempotently(
      candidates,
      async (row) => {
        const { error } = await supabase.from('notifications').insert(row);
        return { error };
      }
    );
  } catch {
    return new Response('Failed to insert reminders', { status: 500 });
  }

  if (pushSecret && insertedRows.length > 0) {
    await Promise.allSettled(
      insertedRows.map((n) =>
        fetch(`${supabaseUrl}/functions/v1/send-push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-push-secret': pushSecret,
          },
          body: JSON.stringify({
            user_id: n.user_id,
            title: n.title,
            body: n.body,
            url: '/',
          }),
        })
      )
    );
  }

  return Response.json({
    inserted: insertedRows.length,
    billingMonth,
  });
});
