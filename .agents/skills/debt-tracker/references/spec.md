# Debt Tracker — Product & Requirements Specification

## 1. Roles & Terminology

| Domain Role | App Label | Responsibilities |
| :--- | :--- | :--- |
| **Borrower (Payer)** | Payer | Proposes debts, chooses Fixed/Flexible plan, receives 1st-of-month reminders, submits immutable payment proof forms, tracks remaining balance & pending-approval preview. |
| **Lender (Receiver)** | Lender | Receives debt proposal alerts, Accepts/Declines proposals, receives payment alerts, views submitted paid forms **read-only**, Acknowledges or Flags payments. |

## 2. Debt Lifecycle & State Machine

```text
[pending] --(Lender Accepts)--> [active] --(Remaining hits ₹0)--> [settled]
    │                              ▲
    └──(Lender Declines)──> [declined] --(Payer edits & resubmits)──> [pending]
```

### Debt Creation Form (Submitted by Payer)
- **Title / Reason** (required, e.g., `"Laptop loan"`)
- **Lender Email** (required, links to Lender account; visible immediately if registered or upon signup with that email)
- **Total Amount** (required, positive numeric, default currency **INR (`₹`)**)
- **Repayment Plan**:
  - **Fixed:** Payer specifies a **Fixed Monthly Amount** (`> 0` and `<= Total Amount`).
  - **Flexible:** No fixed monthly installment; Payer can pay any positive amount up to remaining balance.
- **Notes** (optional)

### Immutability on Acceptance
- While `pending` or `declined`: Payer can edit or cancel the proposal.
- Once Lender clicks **Accept**:
  - Status becomes `active`.
  - `total_amount`, `currency`, `plan_type`, `fixed_amount`, and `lender_id` are **locked permanently**. No user (Payer or Lender) can edit them.

## 3. Debt Tracker View (Active & Settled)

Display on each active debt card/detail page:
- **Total Accepted Amount** (`₹`)
- **Acknowledged Paid Amount** (`₹`)
- **Official Remaining Amount** (`total_amount - acknowledged_amount`)
- **Progress Bar & Percentage**
- **Duration / Timeline**:
  - **Fixed plan:** Estimated remaining installments/months = `ceil(remaining_amount / fixed_amount)`, plus months elapsed since acceptance.
  - **Flexible plan:** Months active since acceptance + payment timeline/count.
- **Payer-Only Pending Preview:** When one or more payments are `pending_acknowledgement`, show **only in the Payer portal**:
  - Status banner: `"Waiting for Lender acknowledgement"`
  - Projected remaining balance: `Official Remaining - Pending Submitted Total` (clearly labeled `"Estimated after Lender approval"` — official balance does **not** change yet).

## 4. Payment Proof Form ("Paid Form")

Available on `active` debts to the **Payer** only:
- **Payee / Receiver Details:** Pre-filled Lender identity + optional payment method / UPI / transaction reference ID.
- **Amount Paid:**
  - **Fixed plan:** Pre-filled with `min(fixed_amount, remaining_amount)` (editable only if paying off a smaller final balance or partial/advance if allowed, always `> 0` and `<= remaining_amount`).
  - **Flexible plan:** Any amount `> 0` and `<= remaining_amount`.
- **Proof Attachment (at least ONE required):**
  - **Screenshot Upload:** `PNG`, `JPG`, or `WebP` (max 5 MB, stored in private bucket).
  - **Share Link:** Valid `https://` URL (e.g., Google Drive / payment receipt link; reject `javascript:`, `data:`, or non-HTTP(S) schemes).
- **Optional Payment Note.**

### Strict Read-Only Rule
- Immediately upon submission:
  - All Payer-submitted fields (`amount_paid`, `payee_details`, `screenshot_path`, `share_link`, `note`, `submitted_at`) are **permanently locked**.
  - **Payer** can view their submitted form **read-only** and sees `"Waiting for acknowledgement"`.
  - **Lender** views the submitted form **strictly read-only** (no edit inputs, no delete) with only two review actions:
    1. **Acknowledge Payment Received** → transitions payment to `acknowledged`, deducts `amount_paid` from `remaining_amount`, and transitions debt to `settled` if `remaining_amount == 0`.
    2. **Flag Issue** → transitions payment to `flagged` with a short Lender reason note; official balance remains unchanged and Payer can submit a new payment form.

## 5. Notifications

| Trigger Event | Recipient | Channels |
| :--- | :--- | :--- |
| Debt proposal created / resubmitted | Lender | In-app + Web Push |
| Debt proposal Accepted / Declined | Payer | In-app + Web Push |
| Monthly 1st reminder (`0 9 1 * *`, active & balance > 0) | Payer | In-app + Web Push |
| Paid Form submitted | Lender | In-app + Web Push |
| Payment Acknowledged or Flagged | Payer | In-app + Web Push |

## 6. Mobile-First UI & UX Priorities

- Designed primarily for mobile viewports (`360px`–`430px` width) with responsive desktop support.
- Thumb-zone primary CTAs, bottom navigation bar (`Tracker`, `Pay / Propose`, `Alerts`, `Profile`), fast loading skeletons, client-side image preview/compression before upload, and clear Indian Rupee (`₹`) formatting (`Intl.NumberFormat('en-IN')`).

