---
name: debt-tracker
description: >-
  Build, plan, review, or extend the Debt Tracker web application in this workspace.
  Trigger whenever working on debt proposals, Fixed/Flexible repayment plans,
  monthly 1st reminders, immutable payment proof forms (screenshot or share link),
  Payer pending-acknowledgement previews, Lender read-only payment verification,
  Postgres RLS/triggers, PWA Web Push notifications, or Render + Supabase free-tier
  deployment.
---

# Debt Tracker Development Skill

Guide all planning, architecture, UI, and security work for the mobile-first **Debt Tracker** application.

## Core Domain Invariants

Enforce these rules at **both** the UI layer and the database (Postgres RLS + triggers) layer:

1. **Clear Actor Roles**
   - **Borrower (Payer):** Creates the debt proposal, selects Fixed or Flexible plan, receives 1st-of-month reminders, and submits payment proof forms.
   - **Lender (Receiver):** Reviews debt proposals (Accept/Decline), receives payment submission notifications, inspects submitted proof forms **strictly read-only**, and clicks **Acknowledge** or **Flag**.
2. **Locked Terms After Acceptance**
   - Debt terms (`total_amount`, `currency`, `plan_type`, `fixed_amount`, `lender_id`) are editable only while `pending` or `declined`.
   - Once the Lender accepts, the debt becomes `active` and its terms are **permanently locked** for all users.
3. **Immutable Paid Form**
   - Once the Payer submits a payment proof form (`amount_paid`, `payee_details`, `screenshot_path`, `share_link`), no one—neither Payer nor Lender—can edit or delete those submitted fields.
4. **Acknowledge-Before-Deduct**
   - Submitted payments start in `pending_acknowledgement`. The official remaining debt balance is **not** deducted on submit.
   - **Payer portal only:** Display `"Waiting for Lender acknowledgement"` and a non-official preview (`Remaining if approved: ₹X`).
   - **Lender portal:** Show the read-only paid form with **Acknowledge Payment Received** (atomically deducts balance and marks `settled` when balance reaches `0`) or **Flag Issue** (adds dispute note without altering Payer's submission).
5. **1st-of-Month Reminder**
   - On day `1` of each month (`0 9 1 * *`), notify the Borrower/Payer (in-app + Web Push) for every `active` debt with `remaining_amount > 0`.

## Reference Documents (Read Before Coding)

- Read [spec.md](./references/spec.md) before designing or editing user flows, forms, tracker calculations, notifications, or UI screens.
- Read [architecture.md](./references/architecture.md) before writing database schemas, RLS policies, triggers, Storage upload logic, Edge Functions, cron schedules, or Render deployment configs.

## Execution Workflow

1. **Plan with existing skills**: For new features, pair with `brainstorming` / `writing-plans` and check `supabase-postgres-best-practices`, `vercel-react-best-practices`, `frontend-design`, and `secure-code-guardian`.
2. **Database-first security**: Implement state locks, read-only enforcement, and balance deduction in Postgres RLS + triggers before wiring UI actions.
3. **Mobile-first UI (Zero AI Slop)**: Design for 360px–430px viewports first using `frontend-design` restraint: crisp ledger typography, `tabular-nums` INR formatting, thumb-friendly actions, Lucide icons, and plain active-voice copy—without generic SaaS gradients, glassmorphism, ALL-CAPS eyebrows, or placeholder copy.
4. **Clean Code & Backend Discipline (Zero AI Slop)**: Keep TypeScript/SQL lean and cohesive—strict types without `any`, shared helpers without duplication, real error handling without `TODO` stubs or mocked production paths, and concise comments explaining *why* rather than *what*.
5. **Verify before finishing**:
   - Confirm TypeScript check and production Vite build (`npm run build`) succeed with zero errors.
   - Verify RLS/trigger rules reject unauthorized `UPDATE`/`DELETE` attempts on accepted debts and submitted payments.
   - Verify `https://`-only link sanitization and private signed-URL screenshot rendering.

