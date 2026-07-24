import { describe, expect, it } from "vitest";
import { getSettlementRequestMessage } from "@/lib/share-trip";

describe("getSettlementRequestMessage", () => {
  it("creates a friendly, ready-to-share settlement request", () => {
    expect(
      getSettlementRequestMessage({
        fromPersonName: "Alex",
        toPersonName: "Sam",
        formattedAmount: "฿420.00",
        tripName: "Laos",
      }),
    ).toBe(
      "Hi Alex — please send Sam ฿420.00 for “Laos”. You can find the trip’s bills in ChopChop!",
    );
  });
});
