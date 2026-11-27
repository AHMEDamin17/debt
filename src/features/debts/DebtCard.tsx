import { ChevronRight, Lock } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { calculateDebtTracker, formatINR } from '../../lib/format';
import type { DebtWithPayments } from './debtApi';

interface DebtCardProps {
  debt: DebtWithPayments;
  currentUserId: string;
  onSelect: (debtId: string) => void;
}

export function DebtCard({ debt, currentUserId, onSelect }: DebtCardProps) {
  const isPayer = debt.borrower_id === currentUserId;
  const pendingAmount = debt.payments
    .filter((p) => p.status === 'pending_acknowledgement')
    .reduce((sum, p) => sum + p.amount_paid, 0);

  const summary = calculateDebtTracker({
    totalAmount: debt.total_amount,
    acknowledgedAmount: debt.acknowledged_amount,
    pendingAmount,
    planType: debt.plan_type,
    fixedAmount: debt.fixed_amount,
    acceptedAt: debt.accepted_at,
  });

  const counterparty = isPayer
    ? debt.lender?.full_name || debt.lender_email
    : debt.borrower?.full_name || debt.borrower?.email || 'Payer';

  return (
    <button
      type="button"
      onClick={() => onSelect(debt.id)}
      className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-slate-300"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500">
              {isPayer ? `To ${counterparty}` : `From ${counterparty}`}
            </span>
            {debt.status === 'active' || debt.status === 'settled' ? (
              <Lock className="h-3 w-3 text-slate-400" aria-label="Locked" />
            ) : null}
          </div>
          <h3 className="truncate text-base font-semibold text-slate-900">
            {debt.title}
          </h3>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <StatusBadge status={debt.status} />
          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </div>
      </div>

      <div className="mt-3 flex items-baseline justify-between">
        <div>
          <span className="text-xs text-slate-500">Remaining</span>
          <div className="text-lg font-semibold tabular-nums text-slate-900">
            {formatINR(summary.remainingAmount, debt.currency)}
          </div>
        </div>
        <div className="text-right text-xs text-slate-600 tabular-nums">
          {debt.plan_type === 'fixed' && summary.estimatedMonthsRemaining !== null
            ? `${summary.estimatedMonthsRemaining} mo left (${formatINR(debt.fixed_amount ?? 0, debt.currency)}/mo)`
            : `Flexible • ${summary.progressPercent}% paid`}
        </div>
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-emerald-600 transition-all"
          style={{ width: `${summary.progressPercent}%` }}
        />
      </div>

      {isPayer && pendingAmount > 0 ? (
        <p className="mt-2 text-xs font-medium text-amber-800">
          Waiting for acknowledgement ({formatINR(pendingAmount, debt.currency)})
        </p>
      ) : null}
    </button>
  );
}

