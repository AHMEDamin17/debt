import { useCallback, useEffect, useState } from 'react';
import { BellRing, LogOut, Plus, X } from 'lucide-react';
import { AppShell, type AppTab } from './components/AppShell';
import { AuthScreen } from './features/auth/AuthScreen';
import { AuthProvider, useAuth } from './features/auth/useAuth';
import { DebtCard } from './features/debts/DebtCard';
import { DebtDetailPage } from './features/debts/DebtDetailPage';
import { ProposeDebtForm } from './features/debts/ProposeDebtForm';
import { listMyDebts, type DebtWithPayments } from './features/debts/debtApi';
import { NotificationFeed } from './features/notifications/NotificationFeed';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './features/notifications/notificationApi';
import {
  getPushStatus,
  isWebPushSupported,
  registerServiceWorker,
  sendTestPush,
  subscribeToWebPush,
  type PushDeviceStatus,
} from './features/notifications/pushClient';
import { PaymentProofModal } from './features/payments/PaymentProofModal';
import { SubmitPaymentForm } from './features/payments/SubmitPaymentForm';
import type { NotificationRow, PaymentRow } from './lib/database.types';
import { supabase } from './lib/supabase';

function TrackerDashboard() {
  const { user, profile, loading, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('tracker');
  const [roleFilter, setRoleFilter] = useState<'payer' | 'lender'>('payer');
  const [debts, setDebts] = useState<DebtWithPayments[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [liveAlert, setLiveAlert] = useState<NotificationRow | null>(null);
  const [selectedDebtId, setSelectedDebtId] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<PaymentRow | null>(null);
  const [showPayForm, setShowPayForm] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pushDeviceStatus, setPushDeviceStatus] =
    useState<PushDeviceStatus>('default');
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!user) return;
    setFetching(true);
    setLoadError(null);
    try {
      const [debtRows, notifRows] = await Promise.all([
        listMyDebts(user.id),
        listNotifications(user.id),
      ]);
      setDebts(debtRows);
      setNotifications(notifRows);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load your data.'
      );
    } finally {
      setFetching(false);
    }
  }, [user]);

  useEffect(() => {
    void registerServiceWorker().then(() =>
      getPushStatus().then(setPushDeviceStatus)
    );
  }, []);

  useEffect(() => {
    if (!user) return;
    void loadData();

    const channel = supabase
      .channel(`user-updates-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const incoming = payload.new as NotificationRow | undefined;
          if (incoming) {
            setLiveAlert(incoming);
            if (
              typeof document !== 'undefined' &&
              document.hidden &&
              'Notification' in window &&
              Notification.permission === 'granted' &&
              'serviceWorker' in navigator
            ) {
              void navigator.serviceWorker.ready.then((reg) =>
                reg.showNotification(incoming.title, {
                  body: incoming.body,
                  icon: '/icons/icon-192.png',
                  badge: '/icons/icon-192.png',
                })
              );
            }
          }
          void loadData();
        }
      )
      .subscribe();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    };
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      void supabase.removeChannel(channel);
    };
  }, [user, loadData]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const selectedDebt = debts.find((d) => d.id === selectedDebtId) ?? null;

  const payerDebts = debts.filter((d) => d.borrower_id === user.id);
  const lenderDebts = debts.filter((d) => d.lender_id === user.id);
  const visibleDebts = roleFilter === 'payer' ? payerDebts : lenderDebts;

  async function handleEnablePush() {
    if (!user) return;
    setPushBusy(true);
    setPushMessage(null);
    try {
      const ok = await subscribeToWebPush(user.id);
      const nextStatus = await getPushStatus();
      setPushDeviceStatus(nextStatus);
      setPushMessage(
        ok
          ? 'Mobile push notifications enabled on this device.'
          : nextStatus === 'denied'
            ? 'Notifications are blocked in your browser site settings.'
            : 'Could not enable push notifications.'
      );
    } catch {
      setPushMessage('Could not enable push notifications on this device.');
    } finally {
      setPushBusy(false);
    }
  }

  async function handleTestPush() {
    setPushBusy(true);
    setPushMessage(null);
    try {
      const result = await sendTestPush();
      if (result.error) {
        setPushMessage(result.error);
      } else if (result.sent === 0) {
        setPushMessage(
          'No active push subscription found on the server. Tap Enable push notifications first.'
        );
      } else {
        setPushMessage(`Sent test alert to ${result.sent} device(s).`);
      }
    } finally {
      setPushBusy(false);
    }
  }

  async function handleOpenDebtFromAlert(debtId: string, notifId: string) {
    try {
      await markNotificationRead(notifId);
    } catch {
      // Non-blocking
    }
    const target = debts.find((d) => d.id === debtId);
    if (target) {
      setRoleFilter(target.borrower_id === user?.id ? 'payer' : 'lender');
    }
    setLiveAlert(null);
    setSelectedDebtId(debtId);
    setShowPayForm(false);
    setActiveTab('tracker');
    void loadData();
  }

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={(tab) => {
        setActiveTab(tab);
        if (tab !== 'tracker') {
          setSelectedDebtId(null);
          setShowPayForm(false);
        }
      }}
      unreadCount={unreadCount}
    >
      {liveAlert ? (
        <div
          role="status"
          className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950"
        >
          <button
            type="button"
            onClick={() => {
              if (liveAlert.debt_id) {
                void handleOpenDebtFromAlert(liveAlert.debt_id, liveAlert.id);
              } else {
                setLiveAlert(null);
              }
            }}
            className="text-left"
          >
            <div className="font-semibold">{liveAlert.title}</div>
            <div className="text-xs text-emerald-900">{liveAlert.body}</div>
          </button>
          <button
            type="button"
            aria-label="Dismiss alert"
            onClick={() => setLiveAlert(null)}
            className="rounded p-1 text-emerald-800 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {loadError ? (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
        >
          {loadError}
        </p>
      ) : null}

      {activeTab === 'tracker' ? (
        selectedDebt ? (
          <>
            <DebtDetailPage
              debt={selectedDebt}
              currentUserId={user.id}
              onBack={() => {
                setSelectedDebtId(null);
                setShowPayForm(false);
              }}
              onRefresh={loadData}
              onSelectPayment={(payment) => setSelectedPayment(payment)}
              renderPaymentTrigger={(availableToSubmit) =>
                showPayForm ? (
                  <SubmitPaymentForm
                    debtId={selectedDebt.id}
                    borrowerId={user.id}
                    lenderName={
                      selectedDebt.lender?.full_name || selectedDebt.lender_email
                    }
                    lenderEmail={selectedDebt.lender_email}
                    planType={selectedDebt.plan_type}
                    fixedAmount={selectedDebt.fixed_amount}
                    remainingAmount={Math.max(
                      0,
                      selectedDebt.total_amount - selectedDebt.acknowledged_amount
                    )}
                    pendingAmount={selectedDebt.payments
                      .filter((p) => p.status === 'pending_acknowledgement')
                      .reduce((sum, p) => sum + p.amount_paid, 0)}
                    currency={selectedDebt.currency}
                    onCancel={() => setShowPayForm(false)}
                    onSuccess={() => {
                      setShowPayForm(false);
                      void loadData();
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    disabled={availableToSubmit <= 0}
                    onClick={() => setShowPayForm(true)}
                    className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Submit payment proof
                  </button>
                )
              }
            />
            {selectedPayment ? (
              <PaymentProofModal
                payment={selectedPayment}
                isLender={selectedDebt.lender_id === user.id}
                currency={selectedDebt.currency}
                onClose={() => setSelectedPayment(null)}
                onReviewed={loadData}
              />
            ) : null}
          </>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 rounded-lg bg-slate-200/70 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setRoleFilter('payer')}
                className={`min-h-[38px] rounded-md px-3 transition-colors ${
                  roleFilter === 'payer'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                You owe ({payerDebts.length})
              </button>
              <button
                type="button"
                onClick={() => setRoleFilter('lender')}
                className={`min-h-[38px] rounded-md px-3 transition-colors ${
                  roleFilter === 'lender'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                Owed to you ({lenderDebts.length})
              </button>
            </div>

            {fetching && debts.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Loading debts...
              </p>
            ) : visibleDebts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center">
                <p className="text-sm text-slate-600">
                  {roleFilter === 'payer'
                    ? 'No outgoing debts yet.'
                    : 'No incoming debt requests yet.'}
                </p>
                {roleFilter === 'payer' ? (
                  <button
                    type="button"
                    onClick={() => setActiveTab('propose')}
                    className="mt-3 min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm font-medium text-white"
                  >
                    Propose a debt
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-3">
                {visibleDebts.map((debt) => (
                  <DebtCard
                    key={debt.id}
                    debt={debt}
                    currentUserId={user.id}
                    onSelect={(id) => {
                      setSelectedDebtId(id);
                      setShowPayForm(false);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )
      ) : null}

      {activeTab === 'propose' ? (
        <ProposeDebtForm
          currentUserId={user.id}
          onSuccess={() => {
            setRoleFilter('payer');
            setActiveTab('tracker');
            void loadData();
          }}
        />
      ) : null}

      {activeTab === 'alerts' ? (
        <NotificationFeed
          notifications={notifications}
          onOpenDebt={handleOpenDebtFromAlert}
          onMarkAllRead={() => {
            void markAllNotificationsRead(user.id).then(loadData);
          }}
        />
      ) : null}

      {activeTab === 'profile' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-base font-semibold text-slate-900">Account</h2>
            <p className="mt-1 text-sm font-medium text-slate-800">
              {profile?.full_name || 'Signed in user'}
            </p>
            <p className="text-sm text-slate-500">{user.email}</p>
          </div>

          {isWebPushSupported() ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Mobile alerts
                </h3>
                <span className="text-xs font-medium text-slate-600">
                  {pushDeviceStatus === 'subscribed'
                    ? 'Active on device'
                    : pushDeviceStatus === 'denied'
                      ? 'Blocked in browser'
                      : 'Not enabled'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Receive push notifications for proposals, monthly 1st
                reminders, and payment proofs. On iPhone, install to Home Screen
                first.
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={() => void handleEnablePush()}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                >
                  <BellRing className="h-4 w-4" aria-hidden="true" />
                  {pushDeviceStatus === 'subscribed'
                    ? 'Refresh push subscription'
                    : 'Enable push notifications'}
                </button>
                {pushDeviceStatus === 'subscribed' ? (
                  <button
                    type="button"
                    disabled={pushBusy}
                    onClick={() => void handleTestPush()}
                    className="flex min-h-[44px] items-center justify-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    Send test alert
                  </button>
                ) : null}
              </div>
              {pushMessage ? (
                <p className="mt-2 text-xs text-slate-700">{pushMessage}</p>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => void signOut()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-4 text-sm font-medium text-rose-700 hover:bg-rose-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      ) : null}
    </AppShell>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <TrackerDashboard />
    </AuthProvider>
  );
}
