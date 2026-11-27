import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

function generateVapidKeys() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const pubJwk = publicKey.export({ format: 'jwk' });
  const privJwk = privateKey.export({ format: 'jwk' });

  const uncompressedPoint = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(pubJwk.x, 'base64url'),
    Buffer.from(pubJwk.y, 'base64url'),
  ]);

  return {
    publicKey: uncompressedPoint.toString('base64url'),
    privateKey: privJwk.d,
  };
}

const writeEnv = process.argv.includes('--write-env');
const vapid = generateVapidKeys();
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

const subjectEmail = process.env.VAPID_SUBJECT_EMAIL || 'aminkhizer377@gmail.com';
console.log('--- Supabase Edge Function Secrets ---');
console.log(
  `npx supabase secrets set VAPID_PUBLIC_KEY=${vapid.publicKey} VAPID_PRIVATE_KEY=${vapid.privateKey} VAPID_SUBJECT=mailto:${subjectEmail} CRON_SECRET=${cronSecret} PUSH_FUNCTION_SECRET=${pushSecret}\n`
);

console.log('--- GitHub Actions Secrets ---');
console.log(`CRON_SECRET=${cronSecret}`);
