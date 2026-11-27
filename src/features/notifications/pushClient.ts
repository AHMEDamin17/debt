import { supabase } from '../../lib/supabase';

export type PushDeviceStatus =
  | 'unsupported'
  | 'denied'
  | 'default'
  | 'subscribed'
  | 'not_subscribed';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/sw.js');
}

export async function getPushStatus(): Promise<PushDeviceStatus> {
  if (!isWebPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'default') return 'default';

  try {
    const ready = await navigator.serviceWorker.ready;
    const sub = await ready.pushManager.getSubscription();
    return sub ? 'subscribed' : 'not_subscribed';
  } catch {
    return 'not_subscribed';
  }
}

export async function subscribeToWebPush(_userId: string): Promise<boolean> {
  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
  if (!isWebPushSupported() || !vapidPublicKey) {
    return false;
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return false;
  }

  await registerServiceWorker();
  const readyRegistration = await navigator.serviceWorker.ready;

  const existing = await readyRegistration.pushManager.getSubscription?.();
  const subscription =
    existing ??
    (await readyRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
        .buffer as ArrayBuffer,
    }));

  const json = subscription.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) {
    return false;
  }

  const { error } = await supabase.rpc('upsert_push_subscription', {
    p_endpoint: json.endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
  });

  return !error;
}

export async function sendTestPush(): Promise<{
  sent: number;
  error?: string;
}> {
  const { data, error } = await supabase.functions.invoke('send-push', {
    body: { test: true },
  });

  if (error) {
    return {
      sent: 0,
      error:
        'Push service unreachable. Make sure the send-push Edge Function is deployed.',
    };
  }
  const sent = Number((data as { sent?: number } | null)?.sent ?? 0);
  return { sent };
}

export async function triggerDebtPush(debtId: string): Promise<void> {
  try {
    await supabase.functions.invoke('send-push', {
      body: { debt_id: debtId },
    });
  } catch {
    // Non-blocking: in-app Realtime and DB notifications still succeed
  }
}
