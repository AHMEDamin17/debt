import type { DebtStatus, PaymentStatus } from '../lib/database.types';

type BadgeStatus = DebtStatus | PaymentStatus;

const STATUS_META: Record<BadgeStatus, { label: string; style: string }> = {
  pending: {
    label: 'Pending acceptance',
    style: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  active: {
    label: 'Active (Locked)',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  declined: {
    label: 'Declined',
    style: 'border-rose-200 bg-rose-50 text-rose-800',
  },
  settled: {
    label: 'Settled',
    style: 'border-slate-200 bg-slate-100 text-slate-700',
  },
  pending_acknowledgement: {
    label: 'Waiting for acknowledgement',
    style: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  acknowledged: {
    label: 'Acknowledged',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  flagged: {
    label: 'Flagged',
    style: 'border-rose-200 bg-rose-50 text-rose-800',
  },
};

export function StatusBadge({ status }: { status: BadgeStatus }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${meta.style}`}
    >
      {meta.label}
    </span>
  );
}

