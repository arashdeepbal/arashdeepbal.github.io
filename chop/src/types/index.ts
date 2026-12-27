
export type Person = {
  id: string;
  name: string;
  /** Stable per person in a trip; drives animal avatar (stored in DB as avatar_seed). */
  avatarSeed: string;
  archived?: boolean;
};

export type SplitMode = "equal" | "amount" | "percentage";

export type PersonSplit = {
  personId: string;
  amount: number;
};

export type BillItem = {
  id: string;
  description: string;
  amount: number;
  paidBy: string | null;
  sharedWith: string[];
  currency: string;
  date: string; // Calendar date for new bills, ISO timestamp for legacy bills.
  personSplits?: PersonSplit[];
  splitMode?: SplitMode;
  splitPercents?: Record<string, string>;
  revision?: number;
};
