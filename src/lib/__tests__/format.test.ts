import { describe, expect, it } from 'vitest';
import {
  calculateDebtTracker,
  formatINR,
  getDefaultPaymentAmount,
  getMaxPayableAmount,
} from '../format';

describe('formatINR', () => {
  it('formats rupees using Indian numbering system', () => {
    expect(formatINR(125000)).toBe('₹1,25,000.00');
  });
});

describe('calculateDebtTracker', () => {
  it('calculates remaining balance, progress, and rounded-up fixed months', () => {
    const res = calculateDebtTracker({
      totalAmount: 10000,
      acknowledgedAmount: 9000,
      pendingAmount: 0,
      planType: 'fixed',
      fixedAmount: 3000,
      acceptedAt: '2026-09-01T00:00:00Z',
    });
    expect(res.remainingAmount).toBe(1000);
    expect(res.progressPercent).toBe(90);
    expect(res.estimatedMonthsRemaining).toBe(1);
    expect(res.projectedRemainingAfterPending).toBe(1000);
  });

  it('tracks pending acknowledgement projection separately without altering official remaining', () => {
    const res = calculateDebtTracker({
      totalAmount: 10000,
      acknowledgedAmount: 4000,
      pendingAmount: 3000,
      planType: 'flexible',
      fixedAmount: null,
      acceptedAt: '2026-10-01T00:00:00Z',
    });
    expect(res.remainingAmount).toBe(6000);
    expect(res.projectedRemainingAfterPending).toBe(3000);
    expect(res.estimatedMonthsRemaining).toBeNull();
  });

  it('caps default fixed payment at available remaining balance and clamps stacked pending', () => {
    expect(getMaxPayableAmount(1000, 600)).toBe(400);
    expect(getDefaultPaymentAmount(1000, 0, 'fixed', 3000)).toBe(1000);
    expect(getDefaultPaymentAmount(1000, 0, 'flexible', null)).toBeNull();
  });
});

