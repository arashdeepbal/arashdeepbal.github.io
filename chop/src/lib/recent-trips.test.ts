import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetRecentTrip, readRecentTrips, rememberRecentTrip } from "@/lib/recent-trips";

describe("saved trip shortcuts", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps the existing device records and supports older link-only trip IDs", () => {
    const original = { id: "123456", name: "Existing trip", lastOpenedAt: "2026-06-01T00:00:00.000Z" };
    const stored = new Map([["chop:recent-trips", JSON.stringify([original])]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });

    expect(readRecentTrips()).toEqual([original]);
    rememberRecentTrip("old_trip", "Older trip");
    expect(readRecentTrips()).toEqual([
      expect.objectContaining({ id: "old_trip", name: "Older trip" }),
      original,
    ]);
    forgetRecentTrip("123456");
    expect(readRecentTrips().map((trip) => trip.id)).toEqual(["old_trip"]);
  });
});
