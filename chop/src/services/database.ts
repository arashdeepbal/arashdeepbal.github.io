import { supabase } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import { parseCurrencyConversion, type CurrencyConversionSettings } from "@/lib/currency-conversion";
import { getLocalDateKey } from "@/lib/local-date-key";
import type { BillItem, Person } from "@/types";
export type IndividualSettlement = Tables<"individual_settlements">;

export interface TripSnapshot {
  name: string;
  currencyConversion: CurrencyConversionSettings | null;
  people: Person[];
  billItems: BillItem[];
  settlements: IndividualSettlement[];
}

export class TripNotFoundError extends Error {
  constructor() {
    super("Trip not found.");
    this.name = "TripNotFoundError";
  }
}

export function generateEventCode(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return (100000 + (array[0] % 900000)).toString();
}

type BillRow = Tables<"bill_items"> & { bill_item_shares: { participant_id: string }[] };

function mapBill(row: BillRow): BillItem {
  const entries = Array.isArray(row.person_splits)
    ? row.person_splits.filter((entry): entry is Record<string, Json | undefined> =>
      entry !== null && typeof entry === "object" && !Array.isArray(entry)
    )
    : [];
  const { expenseDate, splitMode, splitPercents } = entries[0] ?? {};
  const personSplits = entries.flatMap(({ personId, amount }) =>
    typeof personId === "string" && typeof amount === "number" ? [{ personId, amount }] : []
  );
  return {
    id: row.id,
    description: row.description,
    amount: row.amount,
    currency: row.currency,
    paidBy: row.paid_by,
    sharedWith: row.bill_item_shares.map((share) => share.participant_id),
    date: typeof expenseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate) ? expenseDate : row.date,
    personSplits: personSplits.length ? personSplits : undefined,
    splitMode: splitMode === "equal" || splitMode === "amount" || splitMode === "percentage" ? splitMode : undefined,
    splitPercents: splitPercents && typeof splitPercents === "object" && !Array.isArray(splitPercents)
      ? Object.fromEntries(Object.entries(splitPercents).flatMap(([id, value]) =>
        typeof value === "string" ? [[id, value]] : []
      ))
      : undefined,
  };
}

async function findEvent(eventId: string) {
  const { data, error } = await supabase.from("events")
    .select("id, name, currency_conversion").eq("id", eventId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function joinTrip(code: string) {
  return (await findEvent(code))?.id ?? null;
}

export async function getTripSnapshot(eventId: string): Promise<TripSnapshot> {
  const event = await findEvent(eventId);
  if (!event) throw new TripNotFoundError();

  const [people, bills, settlements] = await Promise.all([
    supabase.from("participants").select("id, name, avatar_seed").eq("event_id", eventId).order("created_at"),
    supabase.from("bill_items").select("*, bill_item_shares(participant_id)").eq("event_id", eventId).order("created_at"),
    supabase.from("individual_settlements").select("*").eq("event_id", eventId).order("created_at"),
  ]);
  if (people.error) throw people.error;
  if (bills.error) throw bills.error;
  if (settlements.error) throw settlements.error;

  return {
    name: event.name,
    currencyConversion: parseCurrencyConversion(event.currency_conversion),
    people: people.data.map((person) => ({
      id: person.id,
      name: person.name,
      avatarSeed: person.avatar_seed,
    })),
    billItems: bills.data.map(mapBill),
    settlements: settlements.data,
  };
}

export async function createEvent(eventId: string, name: string) {
  const { error } = await supabase.from("events").insert({ id: eventId, name });
  if (error) throw error;
}

export async function updateEvent(eventId: string, name: string) {
  const { error } = await supabase.from("events").update({ name }).eq("id", eventId);
  if (error) throw error;
}

export async function savePeople(eventId: string, people: Person[], create: boolean) {
  if (create) {
    const { error } = await supabase.from("participants").insert(
      people.map((person) => ({ id: person.id, event_id: eventId, name: person.name, avatar_seed: person.avatarSeed })),
    );
    if (error) throw error;
    return;
  }

  for (const person of people) {
    const { error } = await supabase.from("participants")
      .update({ name: person.name, avatar_seed: person.avatarSeed }).eq("id", person.id).eq("event_id", eventId);
    if (error) throw error;
  }
}

export async function deleteParticipant(eventId: string, participantId: string) {
  const trip = await getTripSnapshot(eventId);
  const usedInBill = trip.billItems.some((bill) =>
    bill.paidBy === participantId || bill.sharedWith.includes(participantId)
    || bill.personSplits?.some((split) => split.personId === participantId)
  );
  const usedInPayment = trip.settlements.some((payment) =>
    payment.from_person_id === participantId || payment.to_person_id === participantId
  );
  if (usedInBill || usedInPayment) throw new Error("This participant has trip activity.");

  const { error } = await supabase.from("participants").delete().eq("event_id", eventId).eq("id", participantId);
  if (error) throw error;
}

export class TripAmountPrecisionError extends Error {
  constructor() {
    super("Enter an amount with up to two decimal places.");
    this.name = "TripAmountPrecisionError";
  }
}

function checkStoredAmount(amount: number) {
  if (Number(amount.toFixed(2)) !== amount) throw new TripAmountPrecisionError();
}

function billFields(item: BillItem) {
  const expenseDate = getLocalDateKey(item.date);
  const splits: Json[] = item.personSplits?.map((split) => ({ ...split })) ?? [];
  const firstSplit = item.personSplits?.[0];
  // Older clients still read the same personId and amount fields.
  splits[0] = { ...firstSplit, expenseDate, splitMode: item.splitMode, splitPercents: item.splitPercents };
  return {
    description: item.description,
    amount: item.amount,
    currency: item.currency,
    paid_by: item.paidBy,
    date: expenseDate === item.date ? new Date(`${expenseDate}T12:00:00`).toISOString() : item.date,
    person_splits: splits,
  };
}

async function addShares(billId: string, participantIds: string[]) {
  if (!participantIds.length) return;
  const { error } = await supabase.from("bill_item_shares").insert(
    participantIds.map((id) => ({ bill_item_id: billId, participant_id: id })),
  );
  if (error) throw error;
}

export async function saveBill(eventId: string, item: BillItem, editing: boolean) {
  checkStoredAmount(item.amount);
  const fields = billFields(item);
  if (!editing) {
    const { error } = await supabase.from("bill_items").insert({ ...fields, id: item.id, event_id: eventId });
    if (error) throw error;
    try {
      await addShares(item.id, item.sharedWith);
    } catch (error) {
      await deleteBillItem(eventId, item.id);
      throw error;
    }
    return item;
  }

  const { data: previous, error: readError } = await supabase.from("bill_items")
    .select("description, amount, currency, paid_by, date, person_splits, bill_item_shares(participant_id)")
    .eq("event_id", eventId).eq("id", item.id).single();
  if (readError) throw readError;
  const { bill_item_shares: previousShares, ...previousFields } = previous;
  const previousIds = previousShares.map((share) => share.participant_id);
  const additions = item.sharedWith.filter((id) => !previousIds.includes(id));
  const removals = previousIds.filter((id) => !item.sharedWith.includes(id));
  const removeShares = (ids: string[]) =>
    supabase.from("bill_item_shares").delete().eq("bill_item_id", item.id).in("participant_id", ids);
  const updateBill = (values: typeof previousFields) => supabase.from("bill_items")
    .update(values).eq("event_id", eventId).eq("id", item.id).select("id").single();

  await addShares(item.id, additions);
  const update = await updateBill(fields);
  if (update.error) {
    if (additions.length) await removeShares(additions);
    throw update.error;
  }
  if (removals.length) {
    const { error } = await removeShares(removals);
    if (error) {
      await updateBill(previousFields);
      if (additions.length) await removeShares(additions);
      throw error;
    }
  }
  return item;
}

export async function deleteBillItem(eventId: string, billId: string) {
  const { error } = await supabase.from("bill_items").delete().eq("event_id", eventId).eq("id", billId);
  if (error) throw error;
}

export async function updateEventCurrencyConversion(eventId: string, settings: CurrencyConversionSettings | null) {
  const { error } = await supabase.from("events").update({ currency_conversion: settings }).eq("id", eventId);
  if (error) throw error;
}

export async function addSettlement(
  eventId: string,
  payment: { requestId: string; fromPersonId: string; toPersonId: string; currency: string; amount: number },
): Promise<IndividualSettlement> {
  checkStoredAmount(payment.amount);
  const { data, error } = await supabase.from("individual_settlements").insert({
    id: payment.requestId,
    event_id: eventId,
    from_person_id: payment.fromPersonId,
    to_person_id: payment.toPersonId,
    currency: payment.currency,
    amount: payment.amount,
  }).select("*").single();
  if (!error) return data;
  if (error.code !== "23505") throw error;
  const existing = await supabase.from("individual_settlements")
    .select("*").eq("event_id", eventId).eq("id", payment.requestId).single();
  if (existing.error) throw existing.error;
  return existing.data;
}

export async function removeSettlement(eventId: string, settlementId: string) {
  const { error } = await supabase.from("individual_settlements").delete().eq("event_id", eventId).eq("id", settlementId);
  if (error) throw error;
}

export function isConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "40001";
}
