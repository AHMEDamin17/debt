import { describe, expect, it } from 'vitest';
import {
  createPaymentProofSchema,
  debtProposalSchema,
  lenderReviewSchema,
  validateScreenshotFile,
} from '../validation';

describe('debtProposalSchema', () => {
  it('requires fixedAmount <= totalAmount for fixed plan and accepts flexible without fixedAmount', () => {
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
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,hi',
      'http://example.com/rcpt',
    ]) {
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
  it('rejects >5MB or non-raster files and requires feedback when flagging', () => {
    const bigFile = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'big.png',
      { type: 'image/png' }
    );
    expect(validateScreenshotFile(bigFile).valid).toBe(false);

    const svgFile = new File(['<svg/>'], 'bad.svg', {
      type: 'image/svg+xml',
    });
    expect(validateScreenshotFile(svgFile).valid).toBe(false);

    expect(
      lenderReviewSchema.safeParse({ action: 'flagged', feedback: '' }).success
    ).toBe(false);
    expect(
      lenderReviewSchema.safeParse({ action: 'acknowledged', feedback: '' })
        .success
    ).toBe(true);
  });
});

