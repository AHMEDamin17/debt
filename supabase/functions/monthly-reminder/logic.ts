export interface ActiveDebtDigest {
  id: string;
  borrower_id: string;
  title: string;
  currency: string;
  total_amount: number;
  acknowledged_amount: number;
  plan_type: 'fixed' | 'flexible';
  fixed_amount: number | null;
  status: 'pending' | 'declined' | 'active' | 'settled';
}

export interface MonthlyReminderPayload {
  user_id: string;
  debt_id: string;
  type: 'monthly_due';
  billing_month: string;
  title: string;
  body: string;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatInr(amount: number, currency = 'INR'): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function buildMonthlyReminderPayloads(
  debts: ActiveDebtDigest[],
  billingMonth: string,
  alreadyNotifiedDebtIds: Set<string> = new Set()
): MonthlyReminderPayload[] {
  const results: MonthlyReminderPayload[] = [];

  for (const debt of debts) {
    if (debt.status !== 'active') continue;
    const remaining = Math.max(
      0,
      roundCurrency(debt.total_amount - debt.acknowledged_amount)
    );
    if (remaining <= 0) continue;
    if (alreadyNotifiedDebtIds.has(debt.id)) continue;

    const dueAmount =
      debt.plan_type === 'fixed' && debt.fixed_amount
        ? Math.min(debt.fixed_amount, remaining)
        : remaining;

    const formatted = formatInr(dueAmount, debt.currency);
    const body =
      debt.plan_type === 'fixed'
        ? `Monthly payment of ${formatted} is due for "${debt.title}".`
        : `Monthly reminder: ${formatted} remaining on "${debt.title}".`;

    results.push({
      user_id: debt.borrower_id,
      debt_id: debt.id,
      type: 'monthly_due',
      billing_month: billingMonth,
      title: 'Monthly debt payment reminder',
      body,
    });
  }

  return results;
}

export async function insertMonthlyRemindersIdempotently(
  payloads: MonthlyReminderPayload[],
  insertRow: (
    row: MonthlyReminderPayload
  ) => Promise<{ error: { code?: string; message?: string } | null }>
): Promise<MonthlyReminderPayload[]> {
  const inserted: MonthlyReminderPayload[] = [];

  for (const row of payloads) {
    const { error } = await insertRow(row);
    if (!error) {
      inserted.push(row);
      continue;
    }
    if (error.code === '23505') {
      continue;
    }
    throw new Error(error.message || 'Failed to insert monthly reminder');
  }

  return inserted;
}

