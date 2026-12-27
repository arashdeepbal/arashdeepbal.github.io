import { describe, expect, it } from "vitest";
import { getSettlementRequestMessage, getTripCodeUrl, readTripCode } from "@/lib/share-trip";

describe("trip access by link or code", () => {
  const base = "https://chop.example/chop/";

  it("opens a six-digit code and its shared link", () => {
    expect(readTripCode(" 123456 ", base)).toBe("123456");
    expect(readTripCode(getTripCodeUrl("123456", base), base)).toBe("123456");
  });

  it("accepts existing trips that predate six-digit codes", () => {
    expect(readTripCode(`${base}bill/test_mv?ref=shared`, base)).toBe("test_mv");
  });

  it("accepts a hosted Chop link pasted into the local preview", () => {
    expect(readTripCode("https://arashbal.com/chop/bill/123456", "http://127.0.0.1:8081/chop/"))
      .toBe("123456");
  });

  it("rejects invalid codes, unrelated links and paths with extra segments", () => {
    for (const value of ["12345", "guest", "https://other.example/chop/bill/123456", `${base}bill/123456/other`]) {
      expect(readTripCode(value, base)).toBeNull();
    }
  });
});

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
