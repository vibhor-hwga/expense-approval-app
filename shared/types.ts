// Types used by both the API and the React app, so the two cannot drift apart.
export const CATEGORIES = ['Travel', 'Meals', 'Lodging', 'Office', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];
export type Role = 'employee' | 'manager';
export type Status = 'pending' | 'approved' | 'rejected';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  companyId: number;
  companyName: string;
  demo: boolean;
}

export type TeamMember = Pick<User, 'id' | 'name' | 'email' | 'role'>;

export interface Claim {
  id: number;
  employeeName: string;
  title: string;
  category: Category;
  amountPaise: number;
  spentOn: string; // YYYY-MM-DD
  status: Status;
  createdAt: string;
  policyFlags: string[]; // rules broken when submitted; empty if none
}

export interface ClaimEvent {
  id: number;
  action: 'submitted' | 'approved' | 'rejected';
  actorName: string;
  note: string | null;
  createdAt: string;
}

export interface ClaimDetail extends Claim {
  receiptName: string;
  receiptType: string;
  policyReason: string | null;
  events: ClaimEvent[];
}

export interface Policy {
  category: Category;
  limitPaise: number;
}

export interface Summary {
  approvedPaise: number;
  counts: Record<Status, number>;
  byCategory: { category: Category; totalPaise: number }[];
}
