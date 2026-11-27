import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { getPushStatus, subscribeToWebPush } from '../pushClient';

const rpcMock = vi.fn().mockResolvedValue({ error: null });
const invokeMock = vi.fn().mockResolvedValue({ data: { sent: 1 }, error: null });

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpcMock(...args),
    functions: {
      invoke: (...args: unknown[]) => invokeMock(...args),
    },
  },
}));

describe('subscribeToWebPush & PWA manifest', () => {
  it('awaits navigator.serviceWorker.ready and registers via upsert_push_subscription RPC', async () => {
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8');

    const subscribeMock = vi.fn().mockResolvedValue({
      toJSON: () => ({
        endpoint: 'https://push.example/sub1',
        keys: { p256dh: 'key1', auth: 'auth1' },
      }),
    });

    const readyPromise = Promise.resolve({
      pushManager: { subscribe: subscribeMock },
    });

    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: { requestPermission: vi.fn().mockResolvedValue('granted') },
    });
    Object.defineProperty(globalThis.navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn().mockResolvedValue({ pushManager: {} }),
        ready: readyPromise,
      },
    });
    Object.defineProperty(globalThis.window, 'PushManager', {
      configurable: true,
      value: function PushManager() {},
    });

    const ok = await subscribeToWebPush('user-1');
    expect(ok).toBe(true);
    expect(subscribeMock).toHaveBeenCalledOnce();
    expect(rpcMock).toHaveBeenCalledWith('upsert_push_subscription', {
      p_endpoint: 'https://push.example/sub1',
      p_p256dh: 'key1',
      p_auth: 'auth1',
    });
  });

  it('declares 192x192 and 512x512 icons in manifest.webmanifest and ships the files', () => {
    const manifestPath = resolve(process.cwd(), 'public/manifest.webmanifest');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      icons?: Array<{ src: string; sizes: string; type: string }>;
    };

    expect(manifest.icons?.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons?.some((i) => i.sizes === '512x512')).toBe(true);
    for (const icon of manifest.icons ?? []) {
      const iconPath = resolve(
        process.cwd(),
        'public',
        icon.src.replace(/^\//, '')
      );
      expect(existsSync(iconPath)).toBe(true);
    }
  });

  it('reports push subscription state via getPushStatus', async () => {
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: { permission: 'granted', requestPermission: vi.fn() },
    });
    Object.defineProperty(globalThis.navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: vi.fn(),
        ready: Promise.resolve({
          pushManager: {
            getSubscription: vi.fn().mockResolvedValue({ endpoint: 'https://push.example/1' }),
          },
        }),
      },
    });
    Object.defineProperty(globalThis.window, 'PushManager', {
      configurable: true,
      value: function PushManager() {},
    });

    expect(await getPushStatus()).toBe('subscribed');
  });
});

