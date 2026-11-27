import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, X } from 'lucide-react';
import {
  formatINR,
  getDefaultPaymentAmount,
  getMaxPayableAmount,
  type PlanType,
} from '../../lib/format';
import {
  createPaymentProofSchema,
  validateScreenshotFile,
} from '../../lib/validation';
import { submitPaymentProof } from './paymentApi';

interface SubmitPaymentFormProps {
  debtId: string;
  borrowerId: string;
  lenderName: string;
  lenderEmail: string;
  planType: PlanType;
  fixedAmount: number | null;
  remainingAmount: number;
  pendingAmount: number;
  currency?: string;
  onSuccess: () => void;
  onCancel: () => void;
}

export function SubmitPaymentForm({
  debtId,
  borrowerId,
  lenderName,
  lenderEmail,
  planType,
  fixedAmount,
  remainingAmount,
  pendingAmount,
  currency = 'INR',
  onSuccess,
  onCancel,
}: SubmitPaymentFormProps) {
  const maxPayable = getMaxPayableAmount(remainingAmount, pendingAmount);
  const suggestedAmount = getDefaultPaymentAmount(
    remainingAmount,
    pendingAmount,
    planType,
    fixedAmount
  );

  const [amountPaid, setAmountPaid] = useState(
    suggestedAmount !== null ? String(suggestedAmount) : ''
  );
  const [receiverName, setReceiverName] = useState(lenderName);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [referenceId, setReferenceId] = useState('');
  const [shareLink, setShareLink] = useState('');
  const [note, setNote] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    const check = validateScreenshotFile(file);
    if (!check.valid) {
      setError(check.error);
      event.target.value = '';
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setScreenshotFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function clearFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setScreenshotFile(null);
    setPreviewUrl(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedAmount = Number(amountPaid);
    const schema = createPaymentProofSchema(maxPayable);
    const result = schema.safeParse({
      amountPaid: Number.isFinite(parsedAmount) ? parsedAmount : 0,
      receiverName,
      paymentMethod,
      referenceId: referenceId || undefined,
      shareLink: shareLink || undefined,
      hasScreenshot: Boolean(screenshotFile),
      note: note || undefined,
    });

    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Check payment fields.');
      return;
    }

    setSubmitting(true);
    try {
      await submitPaymentProof({
        debtId,
        borrowerId,
        amountPaid: result.data.amountPaid,
        payeeDetails: {
          receiver_name: result.data.receiverName,
          receiver_email: lenderEmail,
          payment_method: result.data.paymentMethod,
          reference_id: result.data.referenceId || undefined,
        },
        screenshotFile,
        shareLink: result.data.shareLink || null,
        note: result.data.note,
      });
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not submit payment proof.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
    >
      <div>
        <h3 className="text-base font-semibold text-slate-900">
          Submit payment proof
        </h3>
        <p className="mt-0.5 text-xs text-slate-600">
          Read-only once uploaded. Available to submit:{' '}
          <strong className="tabular-nums">
            {formatINR(maxPayable, currency)}
          </strong>
        </p>
      </div>

      <div>
        <label
          htmlFor="pay-amount"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Amount paid (₹)
        </label>
        <input
          id="pay-amount"
          type="number"
          inputMode="decimal"
          min="1"
          step="0.01"
          value={amountPaid}
          onChange={(e) => setAmountPaid(e.target.value)}
          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base tabular-nums text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="pay-receiver"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Payee / Receiver name
          </label>
          <input
            id="pay-receiver"
            type="text"
            value={receiverName}
            onChange={(e) => setReceiverName(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
        <div>
          <label
            htmlFor="pay-method"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Payment method
          </label>
          <input
            id="pay-method"
            type="text"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
            placeholder="UPI, Bank transfer, Cash"
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="pay-ref"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          UTR / Transaction reference (optional)
        </label>
        <input
          id="pay-ref"
          type="text"
          value={referenceId}
          onChange={(e) => setReferenceId(e.target.value)}
          placeholder="431298765432"
          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      <div>
        <span className="mb-1 block text-sm font-medium text-slate-700">
          Screenshot proof (PNG, JPG, WebP up to 5 MB)
        </span>
        {previewUrl ? (
          <div className="relative overflow-hidden rounded-lg border border-slate-300 bg-white p-2">
            <img
              src={previewUrl}
              alt="Payment proof preview"
              className="max-h-48 w-full rounded object-contain"
            />
            <button
              type="button"
              onClick={clearFile}
              aria-label="Remove screenshot"
              className="absolute top-2 right-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-900/80 text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 hover:border-slate-400">
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            <span>Attach screenshot</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        )}
      </div>

      <div>
        <label
          htmlFor="pay-link"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Or share link (https://)
        </label>
        <input
          id="pay-link"
          type="url"
          value={shareLink}
          onChange={(e) => setShareLink(e.target.value)}
          placeholder="https://drive.google.com/..."
          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
        />
      </div>

      <div>
        <label
          htmlFor="pay-note"
          className="mb-1 block text-sm font-medium text-slate-700"
        >
          Note (optional)
        </label>
        <input
          id="pay-note"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="November installment"
          className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-slate-900 focus:outline-none"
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
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[44px] flex-1 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {submitting ? 'Uploading...' : 'Submit payment proof'}
        </button>
      </div>
    </form>
  );
}

