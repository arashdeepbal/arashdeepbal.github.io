import { describe, expect, it } from "vitest";
import { summarizeParticipantActivity } from "@/lib/participant-activity";
import type { BillItem, Person } from "@/types";

const people: Person[] = [
  { id: "alex", name: "Alex", avatarSeed: "dog" },
  { id: "bea", name: "Bea", avatarSeed: "bear" },
  { id: "sam", name: "Sam", avatarSeed: "fox" },
];
const bill = {
  description: "Dinner",
  date: "2026-12-01",
  paidBy: "bea",
  sharedWith: ["alex", "bea"],
};
const billItems: BillItem[] = [
  { ...bill, id: "dinner", amount: 1200, currency: "¥" },
  { ...bill, id: "tickets", amount: 50, currency: "$", paidBy: "alex" },
  { ...bill, id: "taxi", amount: 500, currency: "¥", sharedWith: ["bea", "sam"] },
];
const payment = { from_person_id: "alex", to_person_id: "bea", currency: "¥" };

describe("participant removal review", () => {
  it("counts linked entries once and totals remaining balances in each currency", () => {
    expect(summarizeParticipantActivity({
      billItems,
      people,
      settlements: [{ ...payment, amount: 100 }],
    }, "alex")).toEqual({
      billCount: 2,
      paymentCount: 1,
      owes: [["¥", 500]],
      owed: [["$", 25]],
    });
  });

  it("still reports linked history when the participant has settled their balance", () => {
    expect(summarizeParticipantActivity({
      billItems: [billItems[0]!],
      people,
      settlements: [{ ...payment, amount: 600 }],
    }, "alex")).toEqual({
      billCount: 1,
      paymentCount: 1,
      owes: [],
      owed: [],
    });
  });
});
