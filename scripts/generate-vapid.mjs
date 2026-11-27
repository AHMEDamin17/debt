import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import webpush from 'web-push';

const writeEnv = process.argv.includes('--write-env');
const vapid = webpush.generateVAPIDKeys();
const cronSecret = randomBytes(24).toString('hex');
const pushSecret = randomBytes(24).toString('hex');

if (writeEnv) {
  const envPath = resolve(process.cwd(), '.env');
  const current = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  const line = `VITE_VAPID_PUBLIC_KEY=${vapid.publicKey}`;
  const updated = /^VITE_VAPID_PUBLIC_KEY=.*$/m.test(current)
    ? current.replace(/^VITE_VAPID_PUBLIC_KEY=.*$/m, line)
    : `${current.trimEnd()}\n${line}\n`;
  writeFileSync(envPath, updated, 'utf8');
  console.log('Updated .env with new VITE_VAPID_PUBLIC_KEY.\n');
}

console.log('--- Frontend / Render Env ---');
console.log(`VITE_VAPID_PUBLIC_KEY=${vapid.publicKey}\n`);

console.log('--- Supabase Edge Function Secrets ---');
console.log(
  `npx supabase secrets set VAPID_PUBLIC_KEY=${vapid.publicKey} VAPID_PRIVATE_KEY=${vapid.privateKey} VAPID_SUBJECT=mailto:admin@example.com CRON_SECRET=${cronSecret} PUSH_FUNCTION_SECRET=${pushSecret}\n`
);

console.log('--- GitHub Actions Secrets ---');
console.log(`CRON_SECRET=${cronSecret}`);
