export interface Creator {
  creator_id: string;
  name: string;
  email: string;
  niche: string;
  standard_fee: number;
  max_fee: number;
}

export interface Invitation {
  invite_id: string;
  creator_id: string;
  campaign: string;
  deliverables: string;
  post_deadline: string;
  manager_email: string;
}

export interface Roster {
  creators: Creator[];
  invitations: Invitation[];
}

export interface ValidationError {
  code: string;
  message: string;
  sheet?: 'Creators' | 'Invitations';
  row?: number;
  field?: string;
}

export type FinalStatus = 'CONFIRMED' | 'DECLINED' | 'NO_RESPONSE' | 'ESCALATED';
