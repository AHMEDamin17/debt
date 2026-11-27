import type { ReactNode } from 'react';
import { Bell, ListChecks, PlusCircle, UserCircle } from 'lucide-react';

export type AppTab = 'tracker' | 'propose' | 'alerts' | 'profile';

interface AppShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  unreadCount: number;
  title?: string;
  children: ReactNode;
}

const TABS: Array<{
  id: AppTab;
  label: string;
  icon: typeof ListChecks;
}> = [
  { id: 'tracker', label: 'Tracker', icon: ListChecks },
  { id: 'propose', label: 'New debt', icon: PlusCircle },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'profile', label: 'Account', icon: UserCircle },
];

export function AppShell({
  activeTab,
  onTabChange,
  unreadCount,
  title = 'Debt Tracker',
  children,
}: AppShellProps) {
  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <h1 className="text-base font-semibold tracking-tight text-slate-900">
            {title}
          </h1>
          <span className="text-xs font-medium text-slate-500">INR (₹)</span>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 py-4">{children}</main>

      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4">
          {TABS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium transition-colors ${
                  isActive
                    ? 'text-slate-900'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
                {id === 'alerts' && unreadCount > 0 ? (
                  <span
                    aria-label={`${unreadCount} unread alerts`}
                    className="absolute top-2 right-[calc(50%-18px)] inline-flex min-w-[18px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-semibold text-white"
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

