import { useState, type ReactNode } from 'react';
import { ArrowLeft, CalendarClock, Lock } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import type { PaymentRow } from '../../lib/database.types';
import { calculateDebtTracker, formatINR } from '../../lib/format';
import { respondToDebtProposal, type DebtWithPayments } from './debtApi';
import { ProposeDebtForm } from './ProposeDebtForm';

interface DebtDetailPageProps {
  debt: DebtWithPayments;
  currentUserId: string;
  onBack: () => void;
  onRefresh: () => Promise<void> | void;
  onSelectPayment?: (payment: PaymentRow) => void;
  renderPaymentTrigger?: (availableToSubmit: number) => ReactNode;
}

export function DebtDetailPage({
  debt,
  currentUserId,
  onBack,
  onRefresh,
  onSelectPayment,
  renderPaymentTrigger,
}: DebtDetailPageProps) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPayer = debt.borrower_id === currentUserId;
  const isLender = debt.lender_id === currentUserId;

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

  async function handleProposalDecision(decision: 'active' | 'declined') {
    setBusy(true);
    setError(null);
    try {
      await respondToDebtProposal(debt.id, decision);
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save decision.'
      );
    } finally {
      setBusy(false);
    }
  }

  if (editing && isPayer && (debt.status === 'pending' || debt.status === 'declined')) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setEditing(false)}
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to debt
        </button>
        <ProposeDebtForm
          currentUserId={currentUserId}
          initialDebt={debt}
          onCancel={() => setEditing(false)}
          onSuccess={() => {
            setEditing(false);
            void onRefresh();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All debts
      </button>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {debt.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isPayer
                ? `Lender: ${debt.lender?.full_name || debt.lender_email}`
                : `Payer: ${debt.borrower?.full_name || debt.borrower?.email || 'Borrower'}`}
            </p>
          </div>
          <StatusBadge status={debt.status} />
        </div>

        {(debt.status === 'active' || debt.status === 'settled') ? (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Terms locked after lender acceptance.</span>
          </div>
        ) : null}

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3">
          <div>
            <div className="text-xs text-slate-500">Official remaining</div>
            <div className="text-xl font-semibold tabular-nums text-slate-900">
              {formatINR(summary.remainingAmount, debt.currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Acknowledged paid</div>
            <div className="text-xl font-semibold tabular-nums text-emerald-700">
              {formatINR(debt.acknowledged_amount, debt.currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Accepted total</div>
            <div className="text-sm font-medium tabular-nums text-slate-800">
              {formatINR(debt.total_amount, debt.currency)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Plan & duration</div>
            <div className="flex items-center gap-1 text-sm font-medium text-slate-800">
              <CalendarClock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {debt.plan_type === 'fixed'
                ? `${summary.estimatedMonthsRemaining ?? 0} mo left`
                : `Flexible (${summary.monthsActive} mo)`}
            </div>
          </div>
        </div>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-emerald-600"
            style={{ width: `${summary.progressPercent}%` }}
          />
        </div>

        {isPayer && pendingAmount > 0 ? (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <div className="font-medium">
              Waiting for Lender acknowledgement
            </div>
            <div className="mt-1 flex items-center justify-between text-xs">
              <span>Pending submitted: {formatINR(pendingAmount, debt.currency)}</span>
              <span>
                Remaining if approved:{' '}
                <strong className="tabular-nums">
                  {formatINR(summary.projectedRemainingAfterPending, debt.currency)}
                </strong>
              </span>
            </div>
          </div>
        ) : null}

        {debt.notes ? (
          <p className="mt-3 text-sm text-slate-600">{debt.notes}</p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            {error}
          </p>
        ) : null}

        {isLender && debt.status === 'pending' ? (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleProposalDecision('declined')}
              className="min-h-[44px] flex-1 rounded-lg border border-rose-300 px-4 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-60"
            >
              Decline
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleProposalDecision('active')}
              className="min-h-[44px] flex-1 rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              Accept debt
            </button>
          </div>
        ) : null}

        {isPayer && (debt.status === 'pending' || debt.status === 'declined') ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="mt-4 min-h-[44px] w-full rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Edit proposal
          </button>
        ) : null}

        {isPayer &&
        debt.status === 'active' &&
        summary.availableToSubmit > 0 &&
        renderPaymentTrigger
          ? renderPaymentTrigger(summary.availableToSubmit)
          : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-900">
          Payment proofs ({debt.payments.length})
        </h3>
        {debt.payments.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">
            No payments submitted yet.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {debt.payments.map((payment) => (
              <li key={payment.id}>
                <button
                  type="button"
                  onClick={() => onSelectPayment?.(payment)}
                  className="flex min-h-[56px] w-full items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-left hover:border-slate-300"
                >
                  <div>
                    <div className="text-sm font-semibold tabular-nums text-slate-900">
                      {formatINR(payment.amount_paid, debt.currency)}
                    </div>
                    <div className="text-xs text-slate-500">
                      {new Date(payment.submitted_at).toLocaleDateString('en-IN')}{' '}
                      • {payment.payee_details.payment_method}
                    </div>
                  </div>
                  <StatusBadge status={payment.status} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

