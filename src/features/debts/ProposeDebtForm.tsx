import { useState, type FormEvent } from 'react';
import { debtProposalSchema, type DebtProposalInput } from '../../lib/validation';
import {
  createDebtProposal,
  updatePendingDebtProposal,
  type DebtWithPayments,
} from './debtApi';

interface ProposeDebtFormProps {
  currentUserId: string;
  initialDebt?: DebtWithPayments;
  onSuccess: () => void;
  onCancel?: () => void;
}

export function ProposeDebtForm({
  currentUserId,
  initialDebt,
  onSuccess,
  onCancel,
}: ProposeDebtFormProps) {
  const [title, setTitle] = useState(initialDebt?.title ?? '');
  const [lenderEmail, setLenderEmail] = useState(
    initialDebt?.lender_email ?? ''
  );
  const [totalAmount, setTotalAmount] = useState(
    initialDebt ? String(initialDebt.total_amount) : ''
  );
  const [planType, setPlanType] = useState<'fixed' | 'flexible'>(
    initialDebt?.plan_type ?? 'fixed'
  );
  const [fixedAmount, setFixedAmount] = useState(
    initialDebt?.fixed_amount ? String(initialDebt.fixed_amount) : ''
  );
  const [notes, setNotes] = useState(initialDebt?.notes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedTotal = Number(totalAmount);
    const parsedFixed = planType === 'fixed' ? Number(fixedAmount) : null;

    const payload: DebtProposalInput = {
      title,
      lenderEmail,
      totalAmount: Number.isFinite(parsedTotal) ? parsedTotal : 0,
      planType,
      fixedAmount:
        planType === 'fixed' && Number.isFinite(parsedFixed)
          ? parsedFixed
          : null,
      notes: notes || undefined,
    };

    const validated = debtProposalSchema.safeParse(payload);
    if (!validated.success) {
      setError(validated.error.issues[0]?.message ?? 'Check debt fields.');
      return;
    }

    setSubmitting(true);
    try {
      if (initialDebt) {
        await updatePendingDebtProposal(initialDebt.id, validated.data);
      } else {
        await createDebtProposal(validated.data, currentUserId);
      }
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save debt proposal.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900">
          {initialDebt ? 'Update debt proposal' : 'Propose a debt'}
        </h2>
        <p className="mt-0.5 text-xs text-slate-600">
          Terms lock permanently once the lender accepts. Reminders trigger on
          the 1st of every month.
        </p>
      </div>

      <div>
        <label
          htmlFor="debt-title"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Title or purpose
        </label>
        <input
          id="debt-title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Laptop purchase"
          className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="lender-email"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Lender email
        </label>
        <input
          id="lender-email"
          type="email"
          value={lenderEmail}
          onChange={(e) => setLenderEmail(e.target.value)}
          placeholder="lender@example.com"
          className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="total-amount"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Total debt amount (₹)
        </label>
        <input
          id="total-amount"
          type="number"
          inputMode="decimal"
          min="1"
          step="0.01"
          value={totalAmount}
          onChange={(e) => setTotalAmount(e.target.value)}
          placeholder="10000"
          className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700">
          Repayment plan
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['fixed', 'Fixed monthly', 'Set installment each month'],
              ['flexible', 'Flexible', 'Pay any amount anytime'],
            ] as const
          ).map(([value, label, hint]) => (
            <button
              key={value}
              type="button"
              onClick={() => setPlanType(value)}
              aria-pressed={planType === value}
              className={`min-h-[56px] rounded-lg border p-3 text-left transition-colors ${
                planType === value
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-slate-300'
              }`}
            >
              <div className="text-sm font-medium">{label}</div>
              <div
                className={`mt-0.5 text-xs ${
                  planType === value ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {hint}
              </div>
            </button>
          ))}
        </div>
      </fieldset>

      {planType === 'fixed' ? (
        <div>
          <label
            htmlFor="fixed-amount"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Fixed monthly amount (₹)
          </label>
          <input
            id="fixed-amount"
            type="number"
            inputMode="decimal"
            min="1"
            step="0.01"
            value={fixedAmount}
            onChange={(e) => setFixedAmount(e.target.value)}
            placeholder="2000"
            className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-base tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
      ) : null}

      <div>
        <label
          htmlFor="debt-notes"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Notes (optional)
        </label>
        <textarea
          id="debt-notes"
          rows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="UPI repayment by 1st of every month"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
        >
          {error}
        </p>
      ) : null}

      <div className="flex gap-2">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
        ) : null}
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[44px] flex-1 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting
            ? 'Sending...'
            : initialDebt
              ? 'Resubmit proposal'
              : 'Send proposal to lender'}
        </button>
      </div>
    </form>
  );
}

