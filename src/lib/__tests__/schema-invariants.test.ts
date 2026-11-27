import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(
  process.cwd(),
  'supabase/migrations/0001_initial_schema.sql'
);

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
    expect(sql).toContain('create trigger trg_lock_accepted_debt');
    expect(sql).toContain('create trigger trg_enforce_immutable_payment');
    expect(sql).toContain('create trigger trg_apply_acknowledged_payment');
    expect(sql).toContain("share_link ~* '^https://'");
    expect(sql).toContain('handle_new_user');
    expect(sql).toContain('payment-proofs');
    expect(sql).toMatch(/public\s*=\s*false/i);
  });
});

