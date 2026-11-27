# Debt Tracker — Technical Architecture (\$0 Render + Supabase)

## 1. Stack Selection (Zero Cold Start, \$0/Month)

- **Frontend (Render Static Site — \$0, global CDN, 0 cold start):**
  - React + Vite + TypeScript
  - Tailwind CSS + shadcn/ui (mobile-first components)
  - Zod (strict client-side schema & URL/file validation)
  - TanStack Query or lightweight Supabase hooks
  - PWA (`vite-plugin-pwa`) + Service Worker for **Web Push Notifications (VAPID, \$0)**
- **Backend & Data (Supabase Free Tier — \$0):**
  - **Supabase Auth:** Email/Password + Magic Link / Google OAuth
  - **Supabase Postgres:** Relational schema + Row Level Security (RLS) + Triggers for immutability & atomic balance updates
  - **Supabase Storage:** Private bucket `payment-proofs` with short-lived signed URLs
  - **Supabase Realtime:** Live in-app notification badge and tracker updates
  - **Supabase Edge Functions:**
    - `send-push`: Sends Web Push (VAPID) notifications on new DB notification events
    - `monthly-reminder`: Triggered on `0 9 1 * *` (1st of every month) via `pg_cron` or GitHub Actions cron

## 2. Core Postgres Data Model

### `profiles`
- `id uuid primary key references auth.users(id)`
- `email text unique not null`
- `full_name text`
- `created_at timestamptz default now()`

### `debts`
- `id uuid primary key default gen_random_uuid()`
- `borrower_id uuid not null references profiles(id)`
- `lender_id uuid references profiles(id)` (nullable until invitee signs up, matched by `lender_email`)
- `lender_email text not null`
- `title text not null`
- `notes text`
- `currency text not null default 'INR'`
- `total_amount numeric(12,2) not null check (total_amount > 0)`
- `acknowledged_amount numeric(12,2) not null default 0 check (acknowledged_amount >= 0)`
- `plan_type text not null check (plan_type in ('fixed', 'flexible'))`
- `fixed_amount numeric(12,2) check (fixed_amount is null or fixed_amount > 0)`
- `status text not null default 'pending' check (status in ('pending', 'declined', 'active', 'settled'))`
- `accepted_at timestamptz`
- `settled_at timestamptz`
- `created_at timestamptz default now()`
- Constraint: `(plan_type = 'fixed' and fixed_amount is not null and fixed_amount <= total_amount) or (plan_type = 'flexible' and fixed_amount is null)`

### `payments`
- `id uuid primary key default gen_random_uuid()`
- `debt_id uuid not null references debts(id) on delete restrict`
- `submitted_by uuid not null references profiles(id)`
- `amount_paid numeric(12,2) not null check (amount_paid > 0)`
- `payee_details jsonb not null` (e.g. `{ receiver_name, receiver_email, payment_method, reference_id }`)
- `screenshot_path text` (path inside private `payment-proofs` bucket)
- `share_link text` (validated `https://` URL)
- `note text`
- `status text not null default 'pending_acknowledgement' check (status in ('pending_acknowledgement', 'acknowledged', 'flagged'))`
- `lender_feedback text`
- `submitted_at timestamptz not null default now()`
- `reviewed_at timestamptz`
- `reviewed_by uuid references profiles(id)`
- Constraint: `screenshot_path is not null or share_link is not null`

### `notifications`
- `id uuid primary key default gen_random_uuid()`
- `user_id uuid not null references profiles(id)`
- `debt_id uuid references debts(id)`
- `payment_id uuid references payments(id)`
- `type text not null` (`proposal_received`, `proposal_accepted`, `proposal_declined`, `monthly_due`, `payment_submitted`, `payment_acknowledged`, `payment_flagged`)
- `title text not null`
- `body text not null`
- `is_read boolean not null default false`
- `created_at timestamptz default now()`

### `push_subscriptions`
- `id uuid primary key default gen_random_uuid()`
- `user_id uuid not null references profiles(id)`
- `endpoint text not null unique`
- `p256dh text not null`
- `auth text not null`
- `created_at timestamptz default now()`

## 3. Security, RLS & Immutability Guarantees

1. **Debt Lock Trigger (`BEFORE UPDATE ON debts`)**:
   - If `OLD.status in ('active', 'settled')`, block any modification to `total_amount`, `currency`, `plan_type`, `fixed_amount`, `borrower_id`, `lender_id`, `lender_email`, `title`.
   - Only `acknowledged_amount`, `status` (`active -> settled`), and `settled_at` may change via the payment-acknowledgement trigger/RPC.
2. **Payment Immutability Trigger (`BEFORE UPDATE ON payments`)**:
   - Unconditionally reject updates to `debt_id`, `submitted_by`, `amount_paid`, `payee_details`, `screenshot_path`, `share_link`, `note`, `submitted_at`.
   - Allow `status` transition **only** from `pending_acknowledgement` -> `acknowledged` or `flagged`, and **only** when `auth.uid() = debt.lender_id`.
   - Reject `DELETE` on `payments` via RLS (no delete policy).
3. **Atomic Acknowledgement Deduction (`AFTER UPDATE ON payments`)**:
   - When `NEW.status = 'acknowledged'` and `OLD.status = 'pending_acknowledgement'`:
     - Verify `debt.acknowledged_amount + NEW.amount_paid <= debt.total_amount`.
     - Atomically update `debts.acknowledged_amount = acknowledged_amount + NEW.amount_paid`.
     - If `acknowledged_amount == total_amount`, set `debts.status = 'settled'`, `settled_at = now()`.
4. **Private Storage & Safe Links**:
   - `payment-proofs` bucket is **private**. Storage RLS allows `INSERT` only for `borrower_id` on `active` debts and `SELECT` signed URLs only for `borrower_id` or `lender_id` of that debt.
   - Sanitize `share_link` on both client and DB (`share_link ~* '^https://'`), and render links with `rel="noopener noreferrer"`.
5. **No Secrets in Frontend**:
   - Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_VAPID_PUBLIC_KEY` live in the Render Static Site build env. VAPID private key and service role key stay strictly inside Supabase Edge Function secrets.

## 4. Monthly 1st Reminder (`0 9 1 * *`)

- Edge Function `monthly-reminder` requires an authorization bearer/cron secret header.
- Triggered on the 1st of every month at 09:00 IST (`03:30 UTC`) via Supabase `pg_cron` (using `pg_net`) or a free GitHub Actions scheduled workflow.
- Queries `debts` where `status = 'active'` and `total_amount > acknowledged_amount`, inserts `monthly_due` rows into `notifications` (idempotent per `(debt_id, YYYY-MM)`), and dispatches Web Push payloads.

