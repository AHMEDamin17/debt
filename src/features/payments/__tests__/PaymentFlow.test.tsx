import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PaymentRow } from '../../../lib/database.types';
import { PaymentProofModal } from '../PaymentProofModal';
import { SubmitPaymentForm } from '../SubmitPaymentForm';

vi.mock('../paymentApi', () => ({
  submitPaymentProof: vi.fn(),
  getSignedScreenshotUrl: vi.fn().mockResolvedValue('https://example.com/signed.png'),
  reviewPayment: vi.fn(),
}));

const samplePayment: PaymentRow = {
  id: 'pay-1',
  debt_id: 'debt-1',
  submitted_by: 'payer-1',
  amount_paid: 1000,
  payee_details: {
    receiver_name: 'Vikram',
    receiver_email: 'lender@example.com',
    payment_method: 'UPI',
    reference_id: 'UTR12345',
  },
  screenshot_path: null,
  share_link: 'https://drive.google.com/file/d/abc',
  note: 'Final settlement',
  status: 'pending_acknowledgement',
  lender_feedback: null,
  submitted_at: '2026-11-01T10:00:00Z',
  reviewed_at: null,
  reviewed_by: null,
};

describe('Payment flow', () => {
  it('caps fixed installment default at available remaining balance and requires screenshot or https link', async () => {
    render(
      <SubmitPaymentForm
        debtId="debt-1"
        borrowerId="payer-1"
        lenderName="Vikram"
        lenderEmail="lender@example.com"
        planType="fixed"
        fixedAmount={3000}
        remainingAmount={1000}
        pendingAmount={0}
        onSuccess={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const amountInput = screen.getByLabelText(/amount paid/i) as HTMLInputElement;
    expect(amountInput.value).toBe('1000');

    fireEvent.click(screen.getByRole('button', { name: /submit payment proof/i }));
    expect(
      await screen.findByText(/attach a payment screenshot or provide an https/i)
    ).toBeInTheDocument();
  });

  it('renders submitted paid form read-only and exposes review actions only to lender', () => {
    const { rerender } = render(
      <PaymentProofModal
        payment={samplePayment}
        isLender={false}
        currency="INR"
        onClose={vi.fn()}
        onReviewed={vi.fn()}
      />
    );

    expect(screen.getByText('₹1,000.00')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /open proof link/i });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(
      screen.queryByRole('button', { name: /acknowledge payment/i })
    ).not.toBeInTheDocument();

    rerender(
      <PaymentProofModal
        payment={samplePayment}
        isLender={true}
        currency="INR"
        onClose={vi.fn()}
        onReviewed={vi.fn()}
      />
    );

    expect(
      screen.getByRole('button', { name: /acknowledge payment/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /flag issue/i })
    ).toBeInTheDocument();
  });

  it('allows lender to remove flag and mark a flagged payment as acknowledged', async () => {
    const { reviewPayment } = await import('../paymentApi');
    const flaggedPayment: PaymentRow = {
      ...samplePayment,
      status: 'flagged',
      lender_feedback: 'Wrong UTR',
    };

    const { rerender } = render(
      <PaymentProofModal
        payment={flaggedPayment}
        isLender={false}
        currency="INR"
        onClose={vi.fn()}
        onReviewed={vi.fn()}
      />
    );

    expect(
      screen.queryByRole('button', { name: /remove flag/i })
    ).not.toBeInTheDocument();

    rerender(
      <PaymentProofModal
        payment={flaggedPayment}
        isLender={true}
        currency="INR"
        onClose={vi.fn()}
        onReviewed={vi.fn()}
      />
    );

    const resolveBtn = screen.getByRole('button', { name: /remove flag/i });
    fireEvent.click(resolveBtn);

    expect(reviewPayment).toHaveBeenCalledWith('pay-1', 'acknowledged', undefined);
  });
});

