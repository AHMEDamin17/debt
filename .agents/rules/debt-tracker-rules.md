# Debt Tracker Workspace Rules

Activate and follow `.agents/skills/debt-tracker/SKILL.md` for every task in this repository.

## Non-Negotiable Constraints

1. **Stack & \$0 Hosting**: React + Vite + TypeScript + Tailwind CSS (PWA) on Render Static Site (\$0, zero cold start) backed by Supabase Free Tier (Auth, Postgres RLS, Private Storage, Realtime, Edge Functions).
2. **Mobile-First & Default Currency**: Build UI mobile-first (360px–430px primary viewport) with Indian Rupees (`INR ₹`) as the default currency.
3. **Role & Immutability Security**:
   - Enforce all locks in Postgres RLS and triggers—never rely solely on UI disabled states.
   - Debt terms lock permanently once the Lender accepts.
   - Payment proof forms (`amount_paid`, `payee_details`, `screenshot_path`, `share_link`) are permanently read-only once submitted by the Payer.
4. **Acknowledge-Before-Deduct**: Never deduct the official debt balance when a payment is submitted; deduct only when the Lender clicks **Acknowledge**. Show the pending-approval projection in the Payer portal only.
5. **Safe Proofs & Links**: Store screenshots in a private Supabase Storage bucket (signed URLs) and allow only `https://` share links.
6. **Zero AI Slop (Frontend & Design)**: Use an intentional, uncluttered mobile ledger aesthetic with crisp hierarchy, `tabular-nums` currency figures, Lucide icons, and concise active-voice copy. Never ship purple/rainbow gradients, glowing glassmorphism, tracked-out ALL-CAPS eyebrow tags, identical generic card chrome, decorative emojis in UI controls, or placeholder/mock copy.
7. **Zero AI Slop (Backend & Code)**: Write lean, single-purpose TypeScript and SQL with shared helpers, strict types (zero `any`), explicit error handling, and real Postgres RLS/triggers. Never leave `TODO` stubs, fake/mocked production branches, dead boilerplate wrappers, duplicated validation, or obvious line-by-line narration comments.

