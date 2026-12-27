import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTripSnapshot, TripNotFoundError } from "@/services/database";
import { readTripCode } from "@/lib/share-trip";

const request = vi.hoisted(() => vi.fn<typeof fetch>());

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://chop.example", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: request },
    }),
  };
});

describe("opening a trip", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("loads an older shared trip and its expense through the original tables", async () => {
    const tripId = readTripCode("https://arashbal.com/chop/bill/old_trip", "http://localhost:8081/chop/");
    expect(tripId).toBe("old_trip");
    const timestamp = "2026-06-12T01:00:00+00:00";
    const rows: Record<string, object[]> = {
      events: [{ name: "Older trip", currency_conversion: null }],
      participants: [{ id: "alex", name: "Alex", avatar_seed: "dog" }],
      bill_items: [{
        id: "bill", description: "Meal", amount: 18, currency: "USD", paid_by: "alex", date: timestamp,
        person_splits: [{ personId: "alex", amount: 18 }],
        bill_item_shares: [{ participant_id: "alex" }],
      }],
      individual_settlements: [],
    };
    request.mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : input);
      const table = url.pathname.split("/").at(-1) ?? "";
      expect(url.pathname).toBe(`/rest/v1/${table}`);
      expect(url.searchParams.get(table === "events" ? "id" : "event_id")).toBe("eq.old_trip");
      expect(rows[table]).toBeDefined();
      return Response.json(rows[table]);
    });

    await expect(getTripSnapshot(tripId!)).resolves.toMatchObject({
      name: "Older trip",
      people: [{ id: "alex", name: "Alex", avatarSeed: "dog" }],
      billItems: [{ id: "bill", date: timestamp, sharedWith: ["alex"], personSplits: [{ personId: "alex", amount: 18 }] }],
      settlements: [],
    });
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("distinguishes a missing trip from a rejected database request", async () => {
    request.mockResolvedValueOnce(Response.json([]));
    await expect(getTripSnapshot("123456")).rejects.toBeInstanceOf(TripNotFoundError);

    request.mockResolvedValueOnce(Response.json({ code: "42501", message: "Permission denied" }, { status: 403 }));
    await expect(getTripSnapshot("123456")).rejects.toMatchObject({ code: "42501" });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
