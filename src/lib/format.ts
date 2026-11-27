export type PlanType = 'fixed' | 'flexible';

export interface DebtTrackerInput {
  totalAmount: number;
  acknowledgedAmount: number;
  pendingAmount: number;
  planType: PlanType;
  fixedAmount: number | null;
  acceptedAt: string | null;
}

export interface DebtTrackerSummary {
  remainingAmount: number;
  projectedRemainingAfterPending: number;
  availableToSubmit: number;
  progressPercent: number;
  estimatedMonthsRemaining: number | null;
  monthsActive: number;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatINR(amount: number, currency = 'INR'): string {
  if (currency === 'INR') {
    return inrFormatter.format(amount);
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function getMaxPayableAmount(
  remainingAmount: number,
  pendingAmount: number
): number {
  return Math.max(0, roundCurrency(remainingAmount - pendingAmount));
}

export function getDefaultPaymentAmount(
  remainingAmount: number,
  pendingAmount: number,
  planType: PlanType,
  fixedAmount: number | null
): number | null {
  if (planType !== 'fixed' || fixedAmount === null) {
    return null;
  }
  const available = getMaxPayableAmount(remainingAmount, pendingAmount);
  if (available <= 0) {
    return 0;
  }
  return roundCurrency(Math.min(fixedAmount, available));
}

export function calculateDebtTracker(
  input: DebtTrackerInput,
  now: Date = new Date()
): DebtTrackerSummary {
  const remainingAmount = Math.max(
    0,
    roundCurrency(input.totalAmount - input.acknowledgedAmount)
  );
  const availableToSubmit = getMaxPayableAmount(
    remainingAmount,
    input.pendingAmount
  );
  const progressPercent =
    input.totalAmount > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round((input.acknowledgedAmount / input.totalAmount) * 100)
          )
        )
      : 0;

  const estimatedMonthsRemaining =
    input.planType === 'fixed' && input.fixedAmount && input.fixedAmount > 0
      ? Math.ceil(remainingAmount / input.fixedAmount)
      : null;

  let monthsActive = 0;
  if (input.acceptedAt) {
    const start = new Date(input.acceptedAt);
    if (!Number.isNaN(start.getTime())) {
      const diff =
        (now.getUTCFullYear() - start.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - start.getUTCMonth());
      monthsActive = Math.max(0, diff);
    }
  }

  return {
    remainingAmount,
    projectedRemainingAfterPending: availableToSubmit,
    availableToSubmit,
    progressPercent,
    estimatedMonthsRemaining,
    monthsActive,
  };
}

