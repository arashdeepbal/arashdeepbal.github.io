import { calculateDebtGroups } from "@/lib/calculate-debt-groups";
import type { BillItem } from "@/types";

export function billIncludesParticipant(bill: BillItem, participantId: string) {
  return bill.paidBy === participantId
    || bill.sharedWith.includes(participantId)
    || Boolean(bill.personSplits?.some((split) => split.personId === participantId));
}

export function paymentIncludesParticipant(
  payment: { from_person_id: string; to_person_id: string },
  participantId: string,
) {
  return payment.from_person_id === participantId || payment.to_person_id === participantId;
}

export function summarizeParticipantActivity(
  trip: Parameters<typeof calculateDebtGroups>[0],
  participantId: string,
) {
  const billCount = trip.billItems.filter((bill) => billIncludesParticipant(bill, participantId)).length;
  const paymentCount = trip.settlements.filter((payment) => paymentIncludesParticipant(payment, participantId)).length;
  const owes = new Map<string, number>();
  const owed = new Map<string, number>();

  if (billCount || paymentCount) {
    for (const group of calculateDebtGroups(trip)) {
      const totals = group.fromPerson === participantId ? owes : group.toPerson === participantId ? owed : null;
      if (!totals) continue;
      for (const { currency, amount } of group.amounts) {
        totals.set(currency, (totals.get(currency) ?? 0) + amount);
      }
    }
  }

  return { billCount, paymentCount, owes: [...owes], owed: [...owed] };
}

export type ParticipantActivity = ReturnType<typeof summarizeParticipantActivity>;
