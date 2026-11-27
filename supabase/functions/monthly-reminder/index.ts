import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const cronSecret = Deno.env.get('CRON_SECRET') ?? '';
const pushSecret = Deno.env.get('PUSH_FUNCTION_SECRET') ?? '';

function formatInr(amount: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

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

  const { data: existingRows } = await supabase
    .from('notifications')
    .select('debt_id')
    .eq('type', 'monthly_due')
    .eq('billing_month', billingMonth);

  const alreadyNotified = new Set(
    (existingRows ?? []).map((r) => r.debt_id).filter(Boolean)
  );

  const notificationsToInsert = [];
  for (const debt of activeDebts ?? []) {
    const remaining = Number(debt.total_amount) - Number(debt.acknowledged_amount);
    if (remaining <= 0 || alreadyNotified.has(debt.id)) continue;

    const due =
      debt.plan_type === 'fixed' && debt.fixed_amount
        ? Math.min(Number(debt.fixed_amount), remaining)
        : remaining;

    const formatted = formatInr(due, debt.currency);
    notificationsToInsert.push({
      user_id: debt.borrower_id,
      debt_id: debt.id,
      type: 'monthly_due',
      billing_month: billingMonth,
      title: 'Monthly debt payment reminder',
      body:
        debt.plan_type === 'fixed'
          ? `Monthly payment of ${formatted} is due for "${debt.title}".`
          : `Monthly reminder: ${formatted} remaining on "${debt.title}".`,
    });
  }

  if (notificationsToInsert.length === 0) {
    return Response.json({ inserted: 0, billingMonth });
  }

  const { error: insertError } = await supabase
    .from('notifications')
    .insert(notificationsToInsert);

  if (insertError) {
    return new Response('Failed to insert reminders', { status: 500 });
  }

  if (pushSecret) {
    await Promise.allSettled(
      notificationsToInsert.map((n) =>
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
          }),
        })
      )
    );
  }

  return Response.json({
    inserted: notificationsToInsert.length,
    billingMonth,
  });
});
