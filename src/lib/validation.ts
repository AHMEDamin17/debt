import { z } from 'zod';

export const ALLOWED_SCREENSHOT_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export function isValidHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateScreenshotFile(
  file: File
): { valid: true } | { valid: false; error: string } {
  if (
    !ALLOWED_SCREENSHOT_TYPES.includes(
      file.type as (typeof ALLOWED_SCREENSHOT_TYPES)[number]
    )
  ) {
    return {
      valid: false,
      error: 'Upload a PNG, JPG, or WebP screenshot.',
    };
  }
  if (file.size <= 0 || file.size > MAX_SCREENSHOT_BYTES) {
    return {
      valid: false,
      error: 'Screenshot must be under 5 MB.',
    };
  }
  return { valid: true };
}

export const debtProposalSchema = z
  .object({
    title: z.string().trim().min(2, 'Enter a short title').max(120),
    lenderEmail: z.string().trim().email('Enter a valid lender email').max(254),
    totalAmount: z
      .number()
      .finite()
      .positive('Total amount must be greater than 0')
      .max(100_000_000),
    planType: z.enum(['fixed', 'flexible']),
    fixedAmount: z.number().finite().positive().max(100_000_000).nullable(),
    notes: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.planType === 'fixed') {
      if (data.fixedAmount === null || data.fixedAmount <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fixedAmount'],
          message: 'Enter a fixed monthly amount greater than 0.',
        });
        return;
      }
      if (data.fixedAmount > data.totalAmount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fixedAmount'],
          message: 'Fixed monthly amount cannot exceed total debt.',
        });
      }
    } else if (data.fixedAmount !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fixedAmount'],
        message: 'Flexible plans do not use a fixed monthly amount.',
      });
    }
  });

export type DebtProposalInput = z.infer<typeof debtProposalSchema>;

export function createPaymentProofSchema(maxPayableAmount: number) {
  return z
    .object({
      amountPaid: z
        .number()
        .finite()
        .positive('Amount paid must be greater than 0')
        .max(
          maxPayableAmount,
          `Amount cannot exceed available balance (${maxPayableAmount}).`
        ),
      receiverName: z
        .string()
        .trim()
        .min(1, 'Enter receiver details')
        .max(120),
      paymentMethod: z.string().trim().min(1, 'Enter payment method').max(60),
      referenceId: z.string().trim().max(100).optional(),
      shareLink: z.string().trim().max(500).optional(),
      hasScreenshot: z.boolean(),
      note: z.string().trim().max(500).optional(),
    })
    .superRefine((data, ctx) => {
      const link = data.shareLink?.trim() ?? '';
      if (link.length > 0 && !isValidHttpsUrl(link)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['shareLink'],
          message: 'Share link must be a valid https:// URL.',
        });
      }
      if (!data.hasScreenshot && link.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['shareLink'],
          message: 'Attach a payment screenshot or provide an https:// link.',
        });
      }
    });
}

export type PaymentProofInput = z.infer<
  ReturnType<typeof createPaymentProofSchema>
>;

export const lenderReviewSchema = z
  .object({
    action: z.enum(['acknowledged', 'flagged']),
    feedback: z.string().trim().max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.action === 'flagged' &&
      (!data.feedback || data.feedback.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['feedback'],
        message: 'Provide a short reason when flagging a payment.',
      });
    }
  });

export type LenderReviewInput = z.infer<typeof lenderReviewSchema>;

