import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTripSnapshot, saveBill, setParticipantArchived, TripNotFoundError } from "@/services/database";
import { readTripCode } from "@/lib/share-trip";
import type { BillItem } from "@/types";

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

describe("retrying a new bill", () => {
  const bill: BillItem = {
    id: "bill",
    description: "Dinner",
    amount: 18,
    currency: "$",
    date: "2026-12-27",
    paidBy: "alex",
    sharedWith: ["alex", "bea"],
    personSplits: [{ personId: "alex", amount: 9 }, { personId: "bea", amount: 9 }],
    splitMode: "equal",
  };

  beforeEach(() => {
    request.mockReset();
  });

  it.each([["alex"], ["alex", "bea"]].map((shares) => ({ shares })))(
    "reuses the existing bill and fills in missing shares when $shares were saved",
    async ({ shares }) => {
      request.mockResolvedValueOnce(Response.json({ code: "23505" }, { status: 409 }));
      request.mockResolvedValueOnce(Response.json({
        description: bill.description,
        amount: bill.amount,
        currency: bill.currency,
        paid_by: bill.paidBy,
        date: "2026-12-27T12:00:00.000Z",
        person_splits: bill.personSplits,
        bill_item_shares: shares.map((id) => ({ participant_id: id })),
      }));
      if (shares.length === 1) request.mockResolvedValueOnce(new Response(null, { status: 201 }));
      request.mockResolvedValueOnce(Response.json({ id: bill.id }));

      await expect(saveBill("123456", bill, false)).resolves.toEqual(bill);

      const operations = request.mock.calls.map(([input, init]) => new Request(input, init));
      const billWrite = operations.at(-1)!;
      expect(operations.map((operation) => operation.method)).toEqual(
        shares.length === 1 ? ["POST", "GET", "POST", "PATCH"] : ["POST", "GET", "PATCH"],
      );
      expect(await operations[0].json()).toMatchObject({ id: "bill", event_id: "123456" });
      expect(new URL(billWrite.url).searchParams.get("event_id")).toBe("eq.123456");
      expect(new URL(billWrite.url).searchParams.get("id")).toBe("eq.bill");
      if (shares.length === 1) {
        expect(new URL(operations[2].url).pathname).toBe("/rest/v1/bill_item_shares");
        expect(await operations[2].json()).toEqual([{ bill_item_id: "bill", participant_id: "bea" }]);
      }
    },
  );

  it("reports unrelated insert failures without trying to update a bill", async () => {
    request.mockResolvedValueOnce(Response.json({ code: "42501" }, { status: 403 }));
    await expect(saveBill("123456", bill, false)).rejects.toMatchObject({ code: "42501" });
    expect(request).toHaveBeenCalledTimes(1);
  });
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
      participantArchiveAvailable: false,
      people: [{ id: "alex", name: "Alex", avatarSeed: "dog" }],
      billItems: [{ id: "bill", date: timestamp, sharedWith: ["alex"], personSplits: [{ personId: "alex", amount: 18 }] }],
      settlements: [],
    });
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("loads archived participants with their existing bill and payment history", async () => {
    const archivedAt = "2026-12-27T07:43:12.000Z";
    const rows: Record<string, object[]> = {
      events: [{ name: "Trip", currency_conversion: null }],
      participants: [
        { id: "alex", name: "Alex", avatar_seed: "dog", archived_at: archivedAt },
        { id: "bea", name: "Bea", avatar_seed: "bear", archived_at: null },
      ],
      bill_items: [{
        id: "bill", description: "Meal", amount: 18, currency: "USD", paid_by: "alex", date: archivedAt,
        person_splits: null, bill_item_shares: [{ participant_id: "bea" }],
      }],
      individual_settlements: [{ id: "payment", from_person_id: "bea", to_person_id: "alex", amount: 5 }],
    };
    request.mockImplementation(async (input) => {
      const url = new URL(input instanceof Request ? input.url : input);
      return Response.json(rows[url.pathname.split("/").at(-1) ?? ""]);
    });

    await expect(getTripSnapshot("123456")).resolves.toMatchObject({
      participantArchiveAvailable: true,
      people: [{ id: "alex", archived: true }, { id: "bea", archived: false }],
      billItems: [{ id: "bill", paidBy: "alex", sharedWith: ["bea"] }],
      settlements: [{ id: "payment", to_person_id: "alex" }],
    });
  });

  it("archives and restores by updating only the participant in the selected trip", async () => {
    const updates: Array<{ archived_at: string | null }> = [];
    request.mockImplementation(async (input, init) => {
      const operation = new Request(input, init);
      const url = new URL(operation.url);
      expect(operation.method).toBe("PATCH");
      expect(url.pathname).toBe("/rest/v1/participants");
      expect(url.searchParams.get("event_id")).toBe("eq.123456");
      expect(url.searchParams.get("id")).toBe("eq.alex");
      updates.push(await operation.json());
      return Response.json({ id: "alex" });
    });

    await setParticipantArchived("123456", "alex", true);
    await setParticipantArchived("123456", "alex", false);

    expect(updates).toEqual([
      { archived_at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/) },
      { archived_at: null },
    ]);
  });

  it("distinguishes a missing trip from a rejected database request", async () => {
    request.mockResolvedValueOnce(Response.json([]));
    await expect(getTripSnapshot("123456")).rejects.toBeInstanceOf(TripNotFoundError);

    request.mockResolvedValueOnce(Response.json({ code: "42501", message: "Permission denied" }, { status: 403 }));
    await expect(getTripSnapshot("123456")).rejects.toMatchObject({ code: "42501" });
    expect(request).toHaveBeenCalledTimes(2);
  });
});
