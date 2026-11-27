import { Bell } from 'lucide-react';
import type { NotificationRow } from '../../lib/database.types';

interface NotificationFeedProps {
  notifications: NotificationRow[];
  onOpenDebt: (debtId: string, notificationId: string) => void;
  onMarkAllRead: () => void;
}

export function NotificationFeed({
  notifications,
  onOpenDebt,
  onMarkAllRead,
}: NotificationFeedProps) {
  const hasUnread = notifications.some((n) => !n.is_read);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900">Alerts</h2>
        {hasUnread ? (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="min-h-[36px] rounded-md px-2 text-xs font-medium text-slate-700 hover:bg-slate-200/60"
          >
            Mark all read
          </button>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
          <Bell
            className="mx-auto h-6 w-6 text-slate-400"
            aria-hidden="true"
          />
          <p className="mt-2 text-sm text-slate-600">
            Notifications appear here for proposals, monthly 1st reminders, and
            payment proofs.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {notifications.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  if (item.debt_id) {
                    onOpenDebt(item.debt_id, item.id);
                  }
                }}
                className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                  item.is_read
                    ? 'border-slate-200 bg-white'
                    : 'border-emerald-200 bg-emerald-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(item.created_at).toLocaleDateString('en-IN')}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-700">{item.body}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

