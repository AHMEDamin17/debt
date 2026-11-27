# Debt Tracker MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a mobile-first, \$0-hosted Debt Tracker PWA where a Borrower (Payer) proposes Fixed or Flexible debts, receives 1st-of-month payment reminders, and submits immutable payment-proof forms (screenshot or share link) that a Lender (Receiver) views read-only and acknowledges before the tracker balance deducts.

**Architecture:** React + Vite + TypeScript + Tailwind CSS PWA deployed as a Render Static Site (\$0, zero cold start) backed by Supabase Free Tier (Auth, Postgres with RLS and immutability triggers, Private Storage with signed URLs, Realtime notifications, and Edge Functions for Web Push and `0 9 1 * *` monthly reminders).

**Tech Stack:** React 19, Vite, TypeScript, Tailwind CSS, Zod, Vitest, Testing Library, `vite-plugin-pwa`, Supabase JS v2, Supabase Postgres/Storage/Edge Functions, Render Static Site.

**Spec:** [.agents/skills/debt-tracker/references/spec.md](../../../.agents/skills/debt-tracker/references/spec.md) and [.agents/skills/debt-tracker/references/architecture.md](../../../.agents/skills/debt-tracker/references/architecture.md)

## Global Constraints

- Default currency is `INR` (`₹`), formatted with `Intl.NumberFormat('en-IN')`.
- Primary viewport is mobile (`360px`–`430px`) with >= `44px` touch targets and responsive desktop framing.
- \$0 hosting budget: Render Static Site frontend + Supabase Free Tier backend; zero secrets in `VITE_*` env vars.
- Debt terms lock permanently once `status` becomes `active`; only `pending` or `declined` proposals are editable.
- Submitted payment proof forms (`amount_paid`, `payee_details`, `screenshot_path`, `share_link`, `note`, `submitted_at`) are strictly immutable for both Payer and Lender (enforced by Postgres RLS and triggers).
- Official `acknowledged_amount` deducts **only** when the Lender transitions a payment from `pending_acknowledgement` to `acknowledged`.
- Pending-approval balance projection (`Remaining if approved`) is rendered in the **Payer portal only**.
- Payment proofs require at least one of: private screenshot (`PNG`/`JPG`/`WebP`, `<= 5 MB`) or `https://` share link.
- Zero AI slop (frontend & backend): intentional ledger UI without generic gradients, glassmorphism, ALL-CAPS eyebrows, emoji icons, or filler copy; lean strictly-typed TypeScript/SQL with zero `any`, zero `TODO` stubs, and zero duplicated logic.

## Review Focus

1. **Stacked pending payments exceeding remaining balance:** Payer submits multiple unacknowledged payments whose sum exceeds `remaining_amount` — `calculateDebtTracker` and `getMaxPayableAmount` must compute `availableToSubmit = Math.max(0, remaining - pendingTotal)` (pinned in Task 1 & Task 7).
2. **Lender signs up after debt proposal is created:** Payer enters a `lender_email` with no account yet — `profiles` signup trigger must backfill `debts.lender_id` where `lower(lender_email) = lower(new.email)` (pinned in Task 3).
3. **Unsafe Share Link schemes (`javascript:`, `data:`, `http://`):** Rejected by `paymentProofSchema` and DB `CHECK` constraint, never rendered as unvalidated `href` (pinned in Task 2 & Task 7).
4. **Final Fixed installment smaller than `fixed_amount`:** e.g., `₹10,000` debt at `₹3,000/month` with `₹1,000` left — default payment amount must cap at `₹1,000` and remaining installments must equal `1` (pinned in Task 1 & Task 7).
5. **Duplicate 1st-of-month cron invocations:** Re-running `monthly-reminder` on the same `YYYY-MM` must be idempotent per `(debt_id, billing_month)` (pinned in Task 8).

---

## File Structure

- `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `render.yaml`, `.env.example` — Build, PWA, Vitest, and Render Static Site config
- `src/index.css` — Mobile-first design tokens and Tailwind v4 setup
- `src/lib/format.ts` — `formatINR`, `calculateDebtTracker`, `getDefaultPaymentAmount`
- `src/lib/validation.ts` — Zod schemas for debt proposals, payment proofs, and lender reviews
- `src/lib/supabase.ts` & `src/lib/database.types.ts` — Typed Supabase client
- `supabase/migrations/0001_initial_schema.sql` — Tables, indexes, RLS policies, immutability & balance triggers, Storage bucket policies
- `src/features/auth/useAuth.tsx`, `src/features/auth/AuthScreen.tsx` — Auth state & login/signup screen
- `src/components/AppShell.tsx`, `src/components/StatusBadge.tsx` — Mobile bottom-nav shell & accessible status badges
- `src/features/debts/debtApi.ts`, `src/features/debts/ProposeDebtForm.tsx`, `src/features/debts/DebtCard.tsx`, `src/features/debts/DebtDetailPage.tsx` — Proposal, Lender accept/decline, and tracker views
- `src/features/payments/paymentApi.ts`, `src/features/payments/SubmitPaymentForm.tsx`, `src/features/payments/PaymentProofModal.tsx` — Private screenshot upload, Paid Form submission, and Lender read-only review
- `src/features/notifications/notificationApi.ts`, `src/features/notifications/NotificationFeed.tsx`, `src/features/notifications/pushClient.ts` — Realtime feed + Web Push subscription
- `public/sw.js` — Service worker for Web Push & offline shell
- `supabase/functions/send-push/index.ts`, `supabase/functions/monthly-reminder/index.ts`, `.github/workflows/monthly-reminder.yml` — Push dispatcher and monthly 1st scheduler

---

### Task 1: Project Scaffold, Render Config & Tracker Math

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `render.yaml`, `.env.example`, `src/main.tsx`, `src/App.tsx`, `src/index.css`
- Create: `src/lib/format.ts`
- Test: `src/lib/__tests__/format.test.ts`

**Interfaces:**
- Consumes: none
- Produces:
  - `formatINR(amount: number, currency?: string): string`
  - `calculateDebtTracker(input: { totalAmount: number; acknowledgedAmount: number; pendingAmount: number; planType: 'fixed' | 'flexible'; fixedAmount: number | null; acceptedAt: string | null }): DebtTrackerSummary`
  - `getMaxPayableAmount(remainingAmount: number, pendingAmount: number): number`
  - `getDefaultPaymentAmount(remainingAmount: number, pendingAmount: number, planType: 'fixed' | 'flexible', fixedAmount: number | null): number | null`

- [ ] **Step 1: Initialize Vite React-TS project and install core dependencies**

Run:
```powershell
npx --yes create-vite@latest . --template react-ts --no-interactive
npm install @supabase/supabase-js zod lucide-react tailwindcss @tailwindcss/vite
npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom vite-plugin-pwa
```
Expected: `package.json` created with React, TypeScript, Supabase, Zod, Tailwind v4, and Vitest installed.

- [ ] **Step 2: Configure `vite.config.ts`, `render.yaml`, `.env.example`, and `tsconfig.json` Vitest test setup**

Write `render.yaml` with Render Static Site `buildCommand: npm ci && npm run build`, `staticPublishPath: dist`, SPA fallback rewrite `/* -> /index.html`, and `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`. Write `.env.example` documenting `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_VAPID_PUBLIC_KEY`.

- [ ] **Step 3: Write the failing tests in `src/lib/__tests__/format.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  calculateDebtTracker,
  formatINR,
  getDefaultPaymentAmount,
  getMaxPayableAmount,
} from '../format';

describe('formatINR', () => {
  it('formats rupees using Indian numbering system', () => {
    expect(formatINR(125000)).toBe('₹1,25,000.00');
  });
});

describe('calculateDebtTracker', () => {
  it('calculates remaining balance, progress, and rounded-up fixed months', () => {
    const res = calculateDebtTracker({
      totalAmount: 10000,
      acknowledgedAmount: 9000,
      pendingAmount: 0,
      planType: 'fixed',
      fixedAmount: 3000,
      acceptedAt: '2026-09-01T00:00:00Z',
    });
    expect(res.remainingAmount).toBe(1000);
    expect(res.progressPercent).toBe(90);
    expect(res.estimatedMonthsRemaining).toBe(1);
    expect(res.projectedRemainingAfterPending).toBe(1000);
  });

  it('tracks pending acknowledgement projection separately without altering official remaining', () => {
    const res = calculateDebtTracker({
      totalAmount: 10000,
      acknowledgedAmount: 4000,
      pendingAmount: 3000,
      planType: 'flexible',
      fixedAmount: null,
      acceptedAt: '2026-10-01T00:00:00Z',
    });
    expect(res.remainingAmount).toBe(6000);
    expect(res.projectedRemainingAfterPending).toBe(3000);
    expect(res.estimatedMonthsRemaining).toBeNull();
  });

  it('caps default fixed payment at available remaining balance and clamps stacked pending', () => {
    expect(getMaxPayableAmount(1000, 600)).toBe(400);
    expect(getDefaultPaymentAmount(1000, 0, 'fixed', 3000)).toBe(1000);
    expect(getDefaultPaymentAmount(1000, 0, 'flexible', null)).toBeNull();
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/format.test.ts`
Expected: FAIL because `../format` does not exist yet.

- [ ] **Step 5: Implement `src/lib/format.ts`**

Implement `formatINR`, `calculateDebtTracker`, `getMaxPayableAmount`, and `getDefaultPaymentAmount` using exact paise-safe `Math.round(n * 100) / 100` arithmetic and `Intl.NumberFormat('en-IN')`.

- [ ] **Step 6: Run test and build to verify pass**

Run: `npx vitest run src/lib/__tests__/format.test.ts`
Expected: PASS (4/4 tests).

- [ ] **Step 7: Commit**

```bash
git init && git add -A && git commit -m "chore: scaffold React Vite PWA and add INR tracker math"
```

---

### Task 2: Domain Validation Schemas & Proof Sanitizers

**Files:**
- Create: `src/lib/validation.ts`
- Test: `src/lib/__tests__/validation.test.ts`

**Interfaces:**
- Consumes: `zod`
- Produces:
  - `debtProposalSchema` (`DebtProposalInput`)
  - `createPaymentProofSchema(maxPayableAmount: number)` (`PaymentProofInput`)
  - `lenderReviewSchema` (`LenderReviewInput`)
  - `validateScreenshotFile(file: File): { valid: true } | { valid: false; error: string }`
  - `ALLOWED_SCREENSHOT_TYPES`, `MAX_SCREENSHOT_BYTES` (`5 * 1024 * 1024`)

- [ ] **Step 1: Write the failing tests in `src/lib/__tests__/validation.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  createPaymentProofSchema,
  debtProposalSchema,
  lenderReviewSchema,
  validateScreenshotFile,
} from '../validation';

describe('debtProposalSchema', () => {
  it('requires fixedAmount <= totalAmount for fixed plan and forbids it for flexible', () => {
    expect(
      debtProposalSchema.safeParse({
        title: 'Bike repair',
        lenderEmail: 'lender@example.com',
        totalAmount: 5000,
        planType: 'fixed',
        fixedAmount: 6000,
      }).success
    ).toBe(false);

    expect(
      debtProposalSchema.safeParse({
        title: 'Bike repair',
        lenderEmail: 'lender@example.com',
        totalAmount: 5000,
        planType: 'flexible',
        fixedAmount: null,
      }).success
    ).toBe(true);
  });
});

describe('createPaymentProofSchema', () => {
  const schema = createPaymentProofSchema(4000);

  it('rejects javascript:, data:, and http:// share links', () => {
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'http://example.com/rcpt']) {
      expect(
        schema.safeParse({
          amountPaid: 1000,
          receiverName: 'Ravi',
          paymentMethod: 'UPI',
          shareLink: bad,
          hasScreenshot: false,
        }).success
      ).toBe(false);
    }
  });

  it('requires either screenshot or https share link and enforces maxPayableAmount', () => {
    expect(
      schema.safeParse({
        amountPaid: 1000,
        receiverName: 'Ravi',
        paymentMethod: 'UPI',
        shareLink: '',
        hasScreenshot: false,
      }).success
    ).toBe(false);

    expect(
      schema.safeParse({
        amountPaid: 4500,
        receiverName: 'Ravi',
        paymentMethod: 'UPI',
        shareLink: 'https://drive.google.com/file/d/123',
        hasScreenshot: false,
      }).success
    ).toBe(false);

    expect(
      schema.safeParse({
        amountPaid: 2500,
        receiverName: 'Ravi',
        paymentMethod: 'UPI',
        shareLink: 'https://drive.google.com/file/d/123',
        hasScreenshot: false,
      }).success
    ).toBe(true);
  });
});

describe('validateScreenshotFile & lenderReviewSchema', () => {
  it('rejects >5MB or non-image files and requires feedback when flagging', () => {
    const bigFile = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    expect(validateScreenshotFile(bigFile).valid).toBe(false);

    const exeFile = new File(['x'], 'bad.svg', { type: 'image/svg+xml' });
    expect(validateScreenshotFile(exeFile).valid).toBe(false);

    expect(lenderReviewSchema.safeParse({ action: 'flagged', feedback: '' }).success).toBe(false);
    expect(lenderReviewSchema.safeParse({ action: 'acknowledged', feedback: '' }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/validation.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/validation.ts`**

Implement `debtProposalSchema`, `createPaymentProofSchema`, `lenderReviewSchema`, and `validateScreenshotFile` (`image/png`, `image/jpeg`, `image/webp` only, max 5MB, rejecting SVG/XSS).

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/lib/__tests__/validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/validation.ts src/lib/__tests__/validation.test.ts
git commit -m "feat: add Zod schemas and screenshot/link security validators"
```

---

### Task 3: Supabase Postgres Schema, RLS, Immutability Triggers & Storage

**Files:**
- Create: `supabase/migrations/0001_initial_schema.sql`
- Create: `src/lib/database.types.ts`
- Create: `src/lib/supabase.ts`
- Test: `src/lib/__tests__/schema-invariants.test.ts`

**Interfaces:**
- Consumes: `@supabase/supabase-js`
- Produces:
  - `supabase` client singleton in `src/lib/supabase.ts`
  - `Database`, `DebtRow`, `PaymentRow`, `NotificationRow` types in `src/lib/database.types.ts`
  - Migration SQL defining `profiles`, `debts`, `payments`, `notifications`, `push_subscriptions`, indexes, RLS policies (`(select auth.uid())`), `lock_accepted_debt()`, `enforce_immutable_payment()`, `handle_new_user()` (backfilling `debts.lender_id` when a lender signs up after proposal creation), `notify_debt_and_payment_events()`, and private `payment-proofs` storage policies.

- [ ] **Step 1: Write failing static SQL invariant test in `src/lib/__tests__/schema-invariants.test.ts`**

Verify `0001_initial_schema.sql` enables RLS on all 5 tables, wraps `auth.uid()` in `(select auth.uid())`, indexes all foreign keys, defines `BEFORE UPDATE` immutability triggers on `debts` and `payments`, restricts `share_link` to `^https://`, sets `payment-proofs` bucket `public = false`, and includes the `lender_email` backfill on profile creation.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/lib/__tests__/schema-invariants.test.ts`
Expected: FAIL because migration file does not exist.

- [ ] **Step 3: Author `supabase/migrations/0001_initial_schema.sql`, `src/lib/database.types.ts`, and `src/lib/supabase.ts`**

Follow `supabase-postgres-best-practices`:
- All FK columns indexed (`debts_borrower_id_idx`, `debts_lender_id_idx`, `debts_lender_email_idx`, `payments_debt_id_idx`, `notifications_user_id_created_idx`).
- `prevent_overpay` check inside payment insert/acknowledge trigger ensuring `acknowledged_amount + pending_amount <= total_amount` when submitting or acknowledging.
- No `DELETE` policy on `payments` or active `debts`.
- `notifications` table includes `unique (debt_id, billing_month)` partial index for `type = 'monthly_due'` so the 1st-of-month cron is idempotent at the DB layer too!

- [ ] **Step 4: Run test to verify pass**

Run: `npx vitest run src/lib/__tests__/schema-invariants.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0001_initial_schema.sql src/lib/database.types.ts src/lib/supabase.ts src/lib/__tests__/schema-invariants.test.ts
git commit -m "feat: add Supabase schema with RLS, immutability triggers, and private storage"
```

---

### Task 4: Authentication Flow & Session Provider

**Files:**
- Create: `src/features/auth/useAuth.tsx`
- Create: `src/features/auth/AuthScreen.tsx`
- Test: `src/features/auth/__tests__/AuthScreen.test.tsx`

**Interfaces:**
- Consumes: `supabase` (`src/lib/supabase.ts`)
- Produces: `AuthProvider`, `useAuth(): { user: User | null; profile: ProfileRow | null; loading: boolean; signOut: () => Promise<void> }`, `AuthScreen`

- [ ] **Step 1: Write failing test in `src/features/auth/__tests__/AuthScreen.test.tsx`**

Test email/password validation, magic-link toggle, and non-leaking generic auth error display on failed login.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/auth/__tests__/AuthScreen.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `useAuth.tsx` and `AuthScreen.tsx`**

Provide clean mobile-first Email/Password + Magic Link sign-in/sign-up, capturing `full_name` on signup so Lender/Payer names display cleanly.

- [ ] **Step 4: Run test to verify pass**

Run: `npx vitest run src/features/auth/__tests__/AuthScreen.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/auth/useAuth.tsx src/features/auth/AuthScreen.tsx src/features/auth/__tests__/AuthScreen.test.tsx
git commit -m "feat: add Supabase auth provider and mobile-first sign-in screen"
```

---

### Task 5: Mobile-First App Shell & Design Tokens

**Files:**
- Modify: `index.html`, `src/index.css`, `src/App.tsx`
- Create: `src/components/AppShell.tsx`, `src/components/StatusBadge.tsx`
- Test: `src/components/__tests__/StatusBadge.test.tsx`

**Interfaces:**
- Consumes: `useAuth` (`src/features/auth/useAuth.tsx`)
- Produces: `AppShell` (`tabs: 'tracker' | 'propose' | 'alerts' | 'profile'`, unread badge count), `StatusBadge`

- [ ] **Step 1: Write failing test in `src/components/__tests__/StatusBadge.test.tsx`**

Assert human-readable labels for `pending`, `active`, `declined`, `settled`, `pending_acknowledgement` (`"Waiting for acknowledgement"`), `acknowledged`, and `flagged`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/__tests__/StatusBadge.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `src/index.css`, `src/components/StatusBadge.tsx`, and `src/components/AppShell.tsx`**

Use a crisp ledger aesthetic (high-contrast slate ink `#0F172A`, clean paper `#F8FAFC`, emerald verified `#059669`, amber waiting `#D97706`, tabular numerals `tabular-nums`, sticky bottom tab bar with `>= 44px` tap targets).

- [ ] **Step 4: Run test to verify pass**

Run: `npx vitest run src/components/__tests__/StatusBadge.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add index.html src/index.css src/App.tsx src/components/AppShell.tsx src/components/StatusBadge.tsx src/components/__tests__/StatusBadge.test.tsx
git commit -m "feat: add mobile-first AppShell bottom nav and status badges"
```

---

### Task 6: Debt Proposals, Lender Acceptance & Tracker Views

**Files:**
- Create: `src/features/debts/debtApi.ts`
- Create: `src/features/debts/ProposeDebtForm.tsx`
- Create: `src/features/debts/DebtCard.tsx`
- Create: `src/features/debts/DebtDetailPage.tsx`
- Test: `src/features/debts/__tests__/DebtDetailPage.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `formatINR`, `calculateDebtTracker`, `debtProposalSchema`, `StatusBadge`
- Produces:
  - `listMyDebts(userId: string): Promise<DebtWithPayments[]>`
  - `createDebtProposal(input: DebtProposalInput, borrowerId: string): Promise<DebtRow>`
  - `updatePendingDebtProposal(debtId: string, input: DebtProposalInput): Promise<DebtRow>`
  - `respondToDebtProposal(debtId: string, decision: 'active' | 'declined'): Promise<DebtRow>`
  - `ProposeDebtForm`, `DebtCard`, `DebtDetailPage`

- [ ] **Step 1: Write failing tests in `src/features/debts/__tests__/DebtDetailPage.test.tsx`**

Verify:
1. When logged in as **Payer** on an `active` debt with a `pending_acknowledgement` payment, `"Waiting for Lender acknowledgement"` and `"Remaining if approved"` are rendered, while official `Remaining` stays un-deducted.
2. When logged in as **Lender** on the same debt, the Payer-only `"Remaining if approved"` preview is NOT rendered, and no edit buttons exist on the `active` debt terms.
3. When logged in as **Lender** on a `pending` proposal, **Accept** and **Decline** buttons appear.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/debts/__tests__/DebtDetailPage.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `debtApi.ts`, `ProposeDebtForm.tsx`, `DebtCard.tsx`, and `DebtDetailPage.tsx`**

Ensure Fixed vs. Flexible toggle shows/hides the Fixed Monthly Amount input cleanly, formats INR (`₹`), shows locked badge after acceptance, and separates **As Payer (You Owe)** and **As Lender (Owed to You)** tabs/sections.

- [ ] **Step 4: Run test to verify pass**

Run: `npx vitest run src/features/debts/__tests__/DebtDetailPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/debts/ src/features/debts/__tests__/
git commit -m "feat: add debt proposals, lender acceptance, and tracker duration views"
```

---

### Task 7: Immutable Payment Proof Form & Lender Read-Only Verification

**Files:**
- Create: `src/features/payments/paymentApi.ts`
- Create: `src/features/payments/SubmitPaymentForm.tsx`
- Create: `src/features/payments/PaymentProofModal.tsx`
- Modify: `src/features/debts/DebtDetailPage.tsx`
- Test: `src/features/payments/__tests__/PaymentFlow.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `createPaymentProofSchema`, `validateScreenshotFile`, `getDefaultPaymentAmount`, `getMaxPayableAmount`, `lenderReviewSchema`
- Produces:
  - `submitPaymentProof(params: { debtId: string; borrowerId: string; amountPaid: number; payeeDetails: PayeeDetails; screenshotFile?: File | null; shareLink?: string | null; note?: string }): Promise<PaymentRow>`
  - `getSignedScreenshotUrl(path: string): Promise<string>`
  - `reviewPayment(paymentId: string, action: 'acknowledged' | 'flagged', feedback?: string): Promise<PaymentRow>`
  - `SubmitPaymentForm`, `PaymentProofModal`

- [ ] **Step 1: Write failing tests in `src/features/payments/__tests__/PaymentFlow.test.tsx`**

Verify:
1. Fixed debt pre-fills `min(fixedAmount, availableToSubmit)` (e.g., `₹1,000` when `fixedAmount=3000` and `remaining=1000`).
2. Submitting without either screenshot or `https://` share link displays validation error and blocks upload.
3. `PaymentProofModal` renders all Payer-submitted fields as non-editable text (`input`/`textarea` disabled or plain read-only semantic layout, zero edit controls), renders external link with `rel="noopener noreferrer"`, and shows **Acknowledge Payment Received** + **Flag Issue** buttons **only** to the Lender while `pending_acknowledgement`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/payments/__tests__/PaymentFlow.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `paymentApi.ts`, `SubmitPaymentForm.tsx`, `PaymentProofModal.tsx`, and wire into `DebtDetailPage.tsx`**

Upload screenshots to private `payment-proofs/{debtId}/{uuid}.{ext}` and fetch short-lived signed URLs (`createSignedUrl(path, 300)`) on modal open.

- [ ] **Step 4: Run test to verify pass**

Run: `npx vitest run src/features/payments/__tests__/PaymentFlow.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/features/payments/ src/features/debts/DebtDetailPage.tsx
git commit -m "feat: add immutable paid form upload and lender read-only review"
```

---

### Task 8: Realtime Notifications, PWA Web Push & Monthly 1st Reminder

**Files:**
- Create: `src/features/notifications/notificationApi.ts`
- Create: `src/features/notifications/NotificationFeed.tsx`
- Create: `src/features/notifications/pushClient.ts`
- Create: `public/sw.js`
- Create: `supabase/functions/send-push/index.ts`
- Create: `supabase/functions/monthly-reminder/index.ts`
- Create: `supabase/functions/monthly-reminder/logic.ts`
- Create: `.github/workflows/monthly-reminder.yml`
- Modify: `src/App.tsx`
- Test: `src/features/notifications/__tests__/monthlyReminder.test.ts`

**Interfaces:**
- Consumes: `supabase`
- Produces:
  - `buildMonthlyReminderPayloads(activeDebts: ActiveDebtDigest[], billingMonth: string): MonthlyReminderNotification[]`
  - `NotificationFeed`, `subscribeToWebPush(userId: string): Promise<boolean>`
  - Edge functions `send-push` and `monthly-reminder`

- [ ] **Step 1: Write failing tests in `src/features/notifications/__tests__/monthlyReminder.test.ts`**

Verify `buildMonthlyReminderPayloads`:
1. Generates reminders for `active` debts with `total_amount > acknowledged_amount` and skips `pending`/`declined`/`settled` debts.
2. Includes deterministic `billing_month` (`YYYY-MM`) idempotency key and INR amount text (fixed monthly installment or remaining balance for flexible).
3. Skips debts already present in `alreadyNotifiedDebtIds`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/features/notifications/__tests__/monthlyReminder.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement notification feed, `public/sw.js`, `pushClient.ts`, Edge Functions, and `.github/workflows/monthly-reminder.yml`**

Schedule `.github/workflows/monthly-reminder.yml` on `cron: '30 3 1 * *'` (09:00 IST on the 1st of every month) calling the Supabase `monthly-reminder` Edge Function with `CRON_SECRET`.

- [ ] **Step 4: Run full test suite, typecheck, and production build**

Run: `npx tsc --noEmit && npx vitest run && npm run build`
Expected: TypeScript clean, all Vitest suites PASS, `dist/` builds cleanly for Render Static Site.

- [ ] **Step 5: Commit**

```bash
git add public/sw.js src/features/notifications/ src/App.tsx supabase/functions/ .github/workflows/
git commit -m "feat: add realtime alerts, PWA web push, and monthly 1st reminder"
```

---

## Self-Review

- **Spec coverage:** Every section in `spec.md` and `architecture.md` maps directly to Tasks 1–8 (Roles & Auth -> Task 4; Debt Proposal & Lock -> Tasks 3 & 6; Tracker & Duration -> Tasks 1 & 6; Payer-only pending projection -> Tasks 1 & 6; Immutable Paid Form & Private Screenshot/Link -> Tasks 2, 3, & 7; Lender Read-Only & Acknowledge-Before-Deduct -> Tasks 3 & 7; Monthly 1st Cron & Web Push -> Task 8; Render Static Site `$0` -> Task 1).
- **Type consistency:** `calculateDebtTracker`, `getMaxPayableAmount`, `getDefaultPaymentAmount`, `debtProposalSchema`, `createPaymentProofSchema`, `lenderReviewSchema`, `validateScreenshotFile`, and `buildMonthlyReminderPayloads` use consistent names and signatures across all tasks.
- **Review Focus coverage:** All 5 edge cases have explicit tests pinned in Tasks 1, 2, 3, 7, and 8.

