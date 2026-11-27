import type {
  DebtRow,
  PaymentRow,
  ProfileRow,
} from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import type { DebtProposalInput } from '../../lib/validation';
import { triggerDebtPush } from '../notifications/pushClient';

export type PartySummary = Pick<ProfileRow, 'full_name' | 'email'>;

export interface DebtWithPayments extends DebtRow {
  payments: PaymentRow[];
  borrower?: PartySummary | null;
  lender?: PartySummary | null;
}

function normalizeDebt(raw: Record<string, unknown>): DebtWithPayments {
  const rawPayments = Array.isArray(raw.payments)
    ? (raw.payments as Array<Record<string, unknown>>)
    : [];

  const payments: PaymentRow[] = rawPayments
    .map((p) => ({
      ...(p as unknown as PaymentRow),
      amount_paid: Number(p.amount_paid),
    }))
    .sort(
      (a, b) =>
        new Date(b.submitted_at).getTime() - new Date(a.submitted_at).getTime()
    );

  return {
    ...(raw as unknown as DebtRow),
    total_amount: Number(raw.total_amount),
    acknowledged_amount: Number(raw.acknowledged_amount),
    fixed_amount: raw.fixed_amount === null ? null : Number(raw.fixed_amount),
    payments,
    borrower: (raw.borrower as PartySummary | null) ?? null,
    lender: (raw.lender as PartySummary | null) ?? null,
  };
}

export async function listMyDebts(userId: string): Promise<DebtWithPayments[]> {
  const { data, error } = await supabase
    .from('debts')
    .select(
      '*, payments(*), borrower:profiles!debts_borrower_id_fkey(full_name, email), lender:profiles!debts_lender_id_fkey(full_name, email)'
    )
    .or(`borrower_id.eq.${userId},lender_id.eq.${userId}`)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error('Failed to load debts.');
  }
  return (data ?? []).map((row) =>
    normalizeDebt(row as unknown as Record<string, unknown>)
  );
}

export async function createDebtProposal(
  input: DebtProposalInput,
  borrowerId: string
): Promise<DebtRow> {
  const { data, error } = await supabase
    .from('debts')
    .insert({
      borrower_id: borrowerId,
      lender_email: input.lenderEmail.toLowerCase(),
      title: input.title,
      notes: input.notes?.trim() || null,
      currency: 'INR',
      total_amount: input.totalAmount,
      plan_type: input.planType,
      fixed_amount: input.planType === 'fixed' ? input.fixedAmount : null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not create debt proposal.');
  }
  const created = data as DebtRow;
  void triggerDebtPush(created.id);
  return created;
}

export async function updatePendingDebtProposal(
  debtId: string,
  input: DebtProposalInput
): Promise<DebtRow> {
  const { data, error } = await supabase
    .from('debts')
    .update({
      lender_email: input.lenderEmail.toLowerCase(),
      title: input.title,
      notes: input.notes?.trim() || null,
      total_amount: input.totalAmount,
      plan_type: input.planType,
      fixed_amount: input.planType === 'fixed' ? input.fixedAmount : null,
      status: 'pending',
    })
    .eq('id', debtId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update debt proposal.');
  }
  const updated = data as DebtRow;
  void triggerDebtPush(updated.id);
  return updated;
}

export async function respondToDebtProposal(
  debtId: string,
  decision: 'active' | 'declined'
): Promise<DebtRow> {
  const { data, error } = await supabase
    .from('debts')
    .update({ status: decision })
    .eq('id', debtId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update proposal decision.');
  }
  const updated = data as DebtRow;
  void triggerDebtPush(updated.id);
  return updated;
}

