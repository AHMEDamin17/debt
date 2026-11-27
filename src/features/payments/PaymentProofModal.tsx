import { useEffect, useState } from 'react';
import { ExternalLink, Lock, X } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import type { PaymentRow } from '../../lib/database.types';
import { formatINR } from '../../lib/format';
import { isValidHttpsUrl, lenderReviewSchema } from '../../lib/validation';
import { getSignedScreenshotUrl, reviewPayment } from './paymentApi';

interface PaymentProofModalProps {
  payment: PaymentRow;
  isLender: boolean;
  currency?: string;
  onClose: () => void;
  onReviewed: () => Promise<void> | void;
}

export function PaymentProofModal({
  payment,
  isLender,
  currency = 'INR',
  onClose,
  onReviewed,
}: PaymentProofModalProps) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [showFlagInput, setShowFlagInput] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!payment.screenshot_path) return;
    let active = true;
    getSignedScreenshotUrl(payment.screenshot_path)
      .then((url) => {
        if (active) setSignedUrl(url);
      })
      .catch(() => {
        if (active) setImageError('Screenshot could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [payment.screenshot_path]);

  async function handleAction(action: 'acknowledged' | 'flagged') {
    setError(null);
    const parsed = lenderReviewSchema.safeParse({
      action,
      feedback: action === 'flagged' ? feedback : undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid review input.');
      return;
    }

    setSubmitting(true);
    try {
      await reviewPayment(payment.id, action, parsed.data.feedback);
      await onReviewed();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save payment review.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const safeLink =
    payment.share_link && isValidHttpsUrl(payment.share_link)
      ? payment.share_link
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="paid-form-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View-only payment record</span>
            </div>
            <h2
              id="paid-form-title"
              className="mt-1 text-xl font-semibold tabular-nums text-slate-900"
            >
              {formatINR(payment.amount_paid, currency)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2">
          <StatusBadge status={payment.status} />
        </div>

        <dl className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Payee / Receiver</dt>
            <dd className="text-right font-medium text-slate-900">
              {payment.payee_details.receiver_name}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Receiver email</dt>
            <dd className="text-right text-slate-800">
              {payment.payee_details.receiver_email}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Method</dt>
            <dd className="text-right font-medium text-slate-900">
              {payment.payee_details.payment_method}
            </dd>
          </div>
          {payment.payee_details.reference_id ? (
            <div className="flex justify-between gap-2">
              <dt className="text-slate-500">Reference ID</dt>
              <dd className="text-right font-mono text-xs text-slate-800">
                {payment.payee_details.reference_id}
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500">Submitted</dt>
            <dd className="text-right text-slate-800">
              {new Date(payment.submitted_at).toLocaleString('en-IN')}
            </dd>
          </div>
          {payment.note ? (
            <div className="border-t border-slate-200 pt-2">
              <dt className="text-xs text-slate-500">Note</dt>
              <dd className="mt-0.5 text-slate-800">{payment.note}</dd>
            </div>
          ) : null}
        </dl>

        {payment.screenshot_path ? (
          <div className="mt-4">
            <div className="mb-1.5 text-xs font-medium text-slate-600">
              Uploaded screenshot
            </div>
            {signedUrl ? (
              <img
                src={signedUrl}
                alt="Submitted payment proof"
                className="max-h-72 w-full rounded-lg border border-slate-200 bg-slate-100 object-contain"
              />
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                {imageError ?? 'Loading screenshot...'}
              </div>
            )}
          </div>
        ) : null}

        {safeLink ? (
          <a
            href={safeLink}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Open proof link
          </a>
        ) : null}

        {payment.lender_feedback ? (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            <div className="text-xs font-medium">Lender feedback</div>
            <p className="mt-0.5">{payment.lender_feedback}</p>
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            {error}
          </p>
        ) : null}

        {isLender && payment.status === 'pending_acknowledgement' ? (
          <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
            {showFlagInput ? (
              <div className="space-y-2">
                <label
                  htmlFor="flag-reason"
                  className="block text-sm font-medium text-slate-700"
                >
                  Reason for flagging
                </label>
                <textarea
                  id="flag-reason"
                  rows={2}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Amount does not match bank statement"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFlagInput(false)}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleAction('flagged')}
                    className="min-h-[44px] flex-1 rounded-lg bg-rose-700 px-4 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-60"
                  >
                    {submitting ? 'Saving...' : 'Confirm flag'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowFlagInput(true)}
                  className="min-h-[44px] flex-1 rounded-lg border border-rose-300 px-4 text-sm font-medium text-rose-700 hover:bg-rose-50"
                >
                  Flag issue
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleAction('acknowledged')}
                  className="min-h-[44px] flex-1 rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : 'Acknowledge payment'}
                </button>
              </div>
            )}
          </div>
        ) : null}

        {isLender && payment.status === 'flagged' ? (
          <div className="mt-5 space-y-2 border-t border-slate-200 pt-4">
            <p className="text-xs text-slate-600">
              Issue resolved? Remove the flag to mark this payment as received
              and deduct it from the debt balance.
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAction('acknowledged')}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Remove flag & acknowledge'}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

