import { describe, expect, it } from 'vitest';
import { buildMonthlyReminderPayloads } from '../monthlyReminderLogic';

describe('buildMonthlyReminderPayloads', () => {
  it('generates idempotent reminders only for active debts with remaining balance', () => {
    const payloads = buildMonthlyReminderPayloads(
      [
        {
          id: 'd1',
          borrower_id: 'u1',
          title: 'Laptop',
          currency: 'INR',
          total_amount: 10000,
          acknowledged_amount: 4000,
          plan_type: 'fixed',
          fixed_amount: 2000,
          status: 'active',
        },
        {
          id: 'd2',
          borrower_id: 'u2',
          title: 'Phone',
          currency: 'INR',
          total_amount: 5000,
          acknowledged_amount: 5000,
          plan_type: 'flexible',
          fixed_amount: null,
          status: 'settled',
        },
        {
          id: 'd3',
          borrower_id: 'u1',
          title: 'Rent',
          currency: 'INR',
          total_amount: 8000,
          acknowledged_amount: 2000,
          plan_type: 'flexible',
          fixed_amount: null,
          status: 'active',
        },
      ],
      '2026-12',
      new Set(['d3'])
    );

    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({
      user_id: 'u1',
      debt_id: 'd1',
      type: 'monthly_due',
      billing_month: '2026-12',
    });
    expect(payloads[0].body).toContain('2,000.00');
  });
});
