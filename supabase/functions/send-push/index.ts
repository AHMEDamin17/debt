import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { extractPushRequest, type PushRequest } from './payload.ts';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const vapidPublic = Deno.env.get('VAPID_PUBLIC_KEY') ?? '';
const vapidPrivate = Deno.env.get('VAPID_PRIVATE_KEY') ?? '';
const vapidSubject =
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:aminkhizer377@gmail.com';
const pushSecret = Deno.env.get('PUSH_FUNCTION_SECRET') ?? '';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-push-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  if (!vapidPublic || !vapidPrivate) {
    return jsonResponse({ error: 'VAPID keys not configured' }, 500);
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const rawBody = (await req.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!rawBody) {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);
  let targetPush: PushRequest | null = null;

  const secretHeader = req.headers.get('x-push-secret');
  const authHeader = req.headers.get('authorization');

  if (pushSecret && secretHeader === pushSecret) {
    targetPush = extractPushRequest(rawBody);
    if (!targetPush) {
      return jsonResponse({ error: 'Missing or invalid push payload' }, 400);
    }
  } else if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const authClient = createClient(supabaseUrl, anonKey || serviceRoleKey);
    const { data: userData, error: userErr } =
      await authClient.auth.getUser(token);
    const caller = userData?.user;
    if (userErr || !caller) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    if (rawBody.test === true) {
      targetPush = {
        user_id: caller.id,
        title: 'Debt Tracker alerts active',
        body: 'Push notifications are connected on this device.',
        url: '/',
      };
    } else if (typeof rawBody.debt_id === 'string') {
      const { data: debt } = await supabase
        .from('debts')
        .select('id, borrower_id, lender_id')
        .eq('id', rawBody.debt_id)
        .maybeSingle();

      if (
        !debt ||
        (debt.borrower_id !== caller.id && debt.lender_id !== caller.id)
      ) {
        return jsonResponse({ error: 'Forbidden' }, 403);
      }

      const { data: pendingNotif } = await supabase
        .from('notifications')
        .select('id, user_id, title, body')
        .eq('debt_id', debt.id)
        .is('push_dispatched_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!pendingNotif) {
        return jsonResponse({ sent: 0, skipped: true });
      }

      const { data: claimed } = await supabase
        .from('notifications')
        .update({ push_dispatched_at: new Date().toISOString() })
        .eq('id', pendingNotif.id)
        .is('push_dispatched_at', null)
        .select('id, user_id, title, body')
        .maybeSingle();

      if (!claimed) {
        return jsonResponse({ sent: 0, skipped: true });
      }

      targetPush = {
        user_id: claimed.user_id,
        title: claimed.title,
        body: claimed.body,
        url: '/',
      };
    } else {
      return jsonResponse({ error: 'Missing test or debt_id' }, 400);
    }
  } else {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const { data: subs, error } = await supabase
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth')
    .eq('user_id', targetPush.user_id);

  if (error) {
    return jsonResponse({ error: 'Query error' }, 500);
  }

  let sent = 0;
  for (const sub of subs ?? []) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify({
          title: targetPush.title,
          body: targetPush.body,
          url: targetPush.url,
        })
      );
      sent += 1;
    } catch (err) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await supabase.from('push_subscriptions').delete().eq('id', sub.id);
      }
    }
  }

  return jsonResponse({ sent, totalSubscriptions: subs?.length ?? 0 });
});
