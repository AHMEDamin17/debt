export interface PushRequest {
  user_id: string;
  title: string;
  body: string;
  url: string;
}

export function extractPushRequest(raw: unknown): PushRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  // Direct Edge Function invocation
  if (
    typeof obj.user_id === 'string' &&
    typeof obj.title === 'string' &&
    typeof obj.body === 'string'
  ) {
    const url =
      typeof obj.url === 'string' && obj.url.startsWith('/') ? obj.url : '/';
    return {
      user_id: obj.user_id,
      title: obj.title,
      body: obj.body,
      url,
    };
  }

  // Supabase Database Webhook payload on notifications INSERT
  if (
    obj.type === 'INSERT' &&
    obj.table === 'notifications' &&
    obj.record &&
    typeof obj.record === 'object'
  ) {
    const rec = obj.record as Record<string, unknown>;
    if (
      typeof rec.user_id === 'string' &&
      typeof rec.title === 'string' &&
      typeof rec.body === 'string'
    ) {
      return {
        user_id: rec.user_id,
        title: rec.title,
        body: rec.body,
        url: '/',
      };
    }
  }

  return null;
}

