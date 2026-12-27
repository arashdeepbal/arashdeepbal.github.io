import type { SplitMode } from "@/types";

export interface BillDraft {
  requestId?: string;
  description: string;
  amount: string;
  currency: string;
  date: string;
  paidBy: string | null;
  sharedWith: string[];
  splitMode: SplitMode;
  amounts: Record<string, string>;
  percents: Record<string, string>;
  manualPercents: boolean;
}

const draftKey = (tripId: string, billId?: string) =>
  `chop:bill-draft:${tripId}:${billId ?? "new"}`;

export function readBillDraft(tripId: string, billId?: string): BillDraft | null {
  try {
    const stored = sessionStorage.getItem(draftKey(tripId, billId));
    return stored ? JSON.parse(stored) as BillDraft : null;
  } catch {
    return null;
  }
}

export function storeBillDraft(tripId: string, billId: string | undefined, draft: BillDraft | null) {
  try {
    const key = draftKey(tripId, billId);
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch {
    // The current form still works when session storage is unavailable.
  }
}
