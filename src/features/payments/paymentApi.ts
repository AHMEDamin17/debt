import type { PayeeDetails, PaymentRow } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { validateScreenshotFile } from '../../lib/validation';
import { triggerDebtPush } from '../notifications/pushClient';

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export interface SubmitPaymentParams {
  debtId: string;
  borrowerId: string;
  amountPaid: number;
  payeeDetails: PayeeDetails;
  screenshotFile?: File | null;
  shareLink?: string | null;
  note?: string;
}

export async function submitPaymentProof(
  params: SubmitPaymentParams
): Promise<PaymentRow> {
  let screenshotPath: string | null = null;

  if (params.screenshotFile) {
    const check = validateScreenshotFile(params.screenshotFile);
    if (!check.valid) {
      throw new Error(check.error);
    }
    const ext = MIME_TO_EXT[params.screenshotFile.type] ?? 'png';
    const path = `${params.debtId}/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('payment-proofs')
      .upload(path, params.screenshotFile, {
        contentType: params.screenshotFile.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error('Could not upload screenshot. Please try again.');
    }
    screenshotPath = path;
  }

  const cleanLink = params.shareLink?.trim() || null;

  const { data, error } = await supabase
    .from('payments')
    .insert({
      debt_id: params.debtId,
      submitted_by: params.borrowerId,
      amount_paid: params.amountPaid,
      payee_details: params.payeeDetails,
      screenshot_path: screenshotPath,
      share_link: cleanLink,
      note: params.note?.trim() || null,
    })
    .select('*')
    .single();

  if (error || !data) {
    if (screenshotPath) {
      await supabase.storage.from('payment-proofs').remove([screenshotPath]);
    }
    throw new Error(error?.message || 'Could not submit payment proof.');
  }

  const saved = data as PaymentRow;
  void triggerDebtPush(saved.debt_id);
  return saved;
}

export async function getSignedScreenshotUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('payment-proofs')
    .createSignedUrl(path, 300);

  if (error || !data?.signedUrl) {
    throw new Error('Unable to load screenshot.');
  }
  return data.signedUrl;
}

export async function reviewPayment(
  paymentId: string,
  action: 'acknowledged' | 'flagged',
  feedback?: string
): Promise<PaymentRow> {
  const { data, error } = await supabase
    .from('payments')
    .update({
      status: action,
      lender_feedback: feedback?.trim() || null,
    })
    .eq('id', paymentId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Unable to update payment review.');
  }
  const reviewed = data as PaymentRow;
  void triggerDebtPush(reviewed.debt_id);
  return reviewed;
}

