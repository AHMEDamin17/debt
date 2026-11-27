export type DebtStatus = 'pending' | 'declined' | 'active' | 'settled';
export type PlanType = 'fixed' | 'flexible';
export type PaymentStatus =
  | 'pending_acknowledgement'
  | 'acknowledged'
  | 'flagged';

export type NotificationType =
  | 'proposal_received'
  | 'proposal_accepted'
  | 'proposal_declined'
  | 'monthly_due'
  | 'payment_submitted'
  | 'payment_acknowledged'
  | 'payment_flagged';

export interface PayeeDetails {
  receiver_name: string;
  receiver_email: string;
  payment_method: string;
  reference_id?: string;
}

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
}

export interface DebtRow {
  id: string;
  borrower_id: string;
  lender_id: string | null;
  lender_email: string;
  title: string;
  notes: string | null;
  currency: string;
  total_amount: number;
  acknowledged_amount: number;
  plan_type: PlanType;
  fixed_amount: number | null;
  status: DebtStatus;
  accepted_at: string | null;
  settled_at: string | null;
  created_at: string;
}

export interface PaymentRow {
  id: string;
  debt_id: string;
  submitted_by: string;
  amount_paid: number;
  payee_details: PayeeDetails;
  screenshot_path: string | null;
  share_link: string | null;
  note: string | null;
  status: PaymentStatus;
  lender_feedback: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  debt_id: string | null;
  payment_id: string | null;
  type: NotificationType;
  billing_month: string | null;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow;
        Insert: Omit<ProfileRow, 'created_at'>;
        Update: Partial<Pick<ProfileRow, 'full_name'>>;
      };
      debts: {
        Row: DebtRow;
        Insert: {
          borrower_id: string;
          lender_email: string;
          title: string;
          notes?: string | null;
          currency?: string;
          total_amount: number;
          plan_type: PlanType;
          fixed_amount?: number | null;
        };
        Update: Partial<
          Pick<
            DebtRow,
            | 'lender_email'
            | 'title'
            | 'notes'
            | 'total_amount'
            | 'plan_type'
            | 'fixed_amount'
            | 'status'
          >
        >;
      };
      payments: {
        Row: PaymentRow;
        Insert: {
          debt_id: string;
          submitted_by: string;
          amount_paid: number;
          payee_details: PayeeDetails;
          screenshot_path?: string | null;
          share_link?: string | null;
          note?: string | null;
        };
        Update: {
          status: 'acknowledged' | 'flagged';
          lender_feedback?: string | null;
        };
      };
      notifications: {
        Row: NotificationRow;
        Insert: never;
        Update: { is_read: boolean };
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
        };
        Update: never;
      };
    };
  };
}

