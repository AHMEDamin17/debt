import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { DebtWithPayments } from '../debtApi';
import { DebtDetailPage } from '../DebtDetailPage';

const baseDebt: DebtWithPayments = {
  id: 'debt-1',
  borrower_id: 'payer-1',
  lender_id: 'lender-1',
  lender_email: 'lender@example.com',
  title: 'Laptop loan',
  notes: 'Split over monthly payments',
  currency: 'INR',
  total_amount: 10000,
  acknowledged_amount: 4000,
  plan_type: 'fixed',
  fixed_amount: 2000,
  status: 'active',
  accepted_at: '2026-10-01T00:00:00Z',
  settled_at: null,
  created_at: '2026-09-25T00:00:00Z',
  payments: [
    {
      id: 'pay-1',
      debt_id: 'debt-1',
      submitted_by: 'payer-1',
      amount_paid: 3000,
      payee_details: {
        receiver_name: 'Vikram',
        receiver_email: 'lender@example.com',
        payment_method: 'UPI',
      },
      screenshot_path: 'debt-1/proof.png',
      share_link: null,
      note: 'October transfer',
      status: 'pending_acknowledgement',
      lender_feedback: null,
      submitted_at: '2026-11-01T10:00:00Z',
      reviewed_at: null,
      reviewed_by: null,
    },
  ],
};

describe('DebtDetailPage', () => {
  it('shows payer-only pending acknowledgement projection without deducting official balance', () => {
    render(
      <DebtDetailPage
        debt={baseDebt}
        currentUserId="payer-1"
        onBack={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(
      screen.getByText(/waiting for lender acknowledgement/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/remaining if approved/i)).toHaveTextContent(
      '₹3,000.00'
    );
    expect(screen.getByText('₹6,000.00')).toBeInTheDocument();
  });

  it('hides payer-only projection from lender and shows no edit controls on active debt', () => {
    render(
      <DebtDetailPage
        debt={baseDebt}
        currentUserId="lender-1"
        onBack={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.queryByText(/remaining if approved/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /edit proposal/i })
    ).not.toBeInTheDocument();
  });

  it('shows accept and decline actions to lender on pending proposals', () => {
    render(
      <DebtDetailPage
        debt={{ ...baseDebt, status: 'pending', acknowledged_amount: 0, payments: [] }}
        currentUserId="lender-1"
        onBack={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    expect(
      screen.getByRole('button', { name: /accept debt/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /decline/i })
    ).toBeInTheDocument();
  });
});
