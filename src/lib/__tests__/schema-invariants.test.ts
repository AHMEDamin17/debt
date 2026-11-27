import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/0001_initial_schema.sql'
);
const configTomlPath = resolve(process.cwd(), 'supabase/config.toml');

describe('0001_initial_schema.sql invariants', () => {
  it('enforces RLS, cached auth.uid(), FK indexes, immutability triggers, and private storage', () => {
    const sql = readFileSync(migrationPath, 'utf8');

    for (const table of [
      'profiles',
      'debts',
      'payments',
      'notifications',
      'push_subscriptions',
    ]) {
      expect(sql).toMatch(
        new RegExp(`alter table public\\.${table} enable row level security`, 'i')
      );
    }

    expect(sql).toContain('(select auth.uid())');
    expect(sql).toContain('create index debts_borrower_id_idx');
    expect(sql).toContain('create index debts_lender_id_idx');
    expect(sql).toContain('create index payments_debt_id_idx');
    expect(sql).toContain('create trigger trg_01_resolve_debt_lender');
    expect(sql).toContain('create trigger trg_02_lock_accepted_debt');
    expect(sql).toContain('create trigger trg_enforce_immutable_payment');
    expect(sql).toContain('create trigger trg_apply_acknowledged_payment');
    expect(sql).toContain("share_link ~* '^https://'");
    expect(sql).toContain('handle_new_user');
    expect(sql).toContain('payment-proofs');
    expect(sql).toMatch(/public\s*=\s*false/i);
  });

  it('prevents profile email hijacking, restricts profile visibility, enables realtime, and notifies backfilled lenders', () => {
    const sql = readFileSync(migrationPath, 'utf8');

    expect(sql).toContain('trg_lock_profile_identity');
    expect(sql).not.toMatch(/create policy profiles_select_authenticated[\s\S]*?using\s*\(true\)/i);
    expect(sql).toContain('alter publication supabase_realtime add table public.notifications');
    expect(sql).toMatch(/old\.lender_id is null\s+and\s+new\.lender_id is not null/i);
    expect(sql).toContain('accepted_at is null and settled_at is null');
    expect(sql).toMatch(/old\.status\s*<>\s*'pending'/i);
    expect(sql).toContain('upsert_push_subscription');
    expect(sql).toContain('trg_dispatch_push');
  });

  it('disables gateway JWT verification for secret-authenticated Edge Functions in supabase/config.toml', () => {
    expect(existsSync(configTomlPath)).toBe(true);
    const toml = readFileSync(configTomlPath, 'utf8');
    expect(toml).toMatch(/\[functions\.monthly-reminder\][\s\S]*verify_jwt\s*=\s*false/);
    expect(toml).toMatch(/\[functions\.send-push\][\s\S]*verify_jwt\s*=\s*false/);
  });

  it('includes migration 0002 allowing lender to resolve flagged payments and track push dispatch', () => {
    const m2Path = resolve(
      process.cwd(),
      'supabase/migrations/0002_resolve_flagged_payment_and_push.sql'
    );
    expect(existsSync(m2Path)).toBe(true);
    const sql2 = readFileSync(m2Path, 'utf8');
    expect(sql2).toMatch(/old\.status\s+not\s+in\s*\(\s*'pending_acknowledgement'\s*,\s*'flagged'\s*\)/i);
    expect(sql2).toMatch(/old\.status\s+in\s*\(\s*'pending_acknowledgement'\s*,\s*'flagged'\s*\)\s+and\s+new\.status\s*=\s*'acknowledged'/i);
    expect(sql2).toContain('push_dispatched_at');
  });
});
