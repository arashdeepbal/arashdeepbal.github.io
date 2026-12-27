import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import {
  parseCurrencyConversion,
  type CurrencyConversionSettings,
} from "@/lib/currency-conversion";
import type { BillItem, Person, PersonSplit, SplitMode } from "@/types";
import { getLocalDateKey } from "@/lib/local-date-key";
import { usesTripInvites } from "@/lib/trip-access-mode";
import * as codeTrips from "./code-trip-database";

export { TripAmountPrecisionError } from "./code-trip-database";

export interface IndividualSettlement {
  id: string;
  event_id: string;
  from_person_id: string;
  to_person_id: string;
  currency: string;
  amount: number;
  settled_at: string;
  created_at: string;
}

interface LedgerBill {
  id: string;
  description: string;
  amount: number;
  currency: string;
  paid_by: string | null;
  date: string;
  expense_date: string | null;
  person_splits: Json;
  split_mode: SplitMode | null;
  split_percents: Record<string, string> | null;
  revision: number;
  shared_with: string[];
}

interface LedgerTrip {
  name: string;
  revision: number;
  currencyConversion: Json;
  inviteCode: string;
  bills: LedgerBill[];
  people: { id: string; name: string; avatar_seed: string; archived_at: string | null }[];
  payments: IndividualSettlement[];
}

export interface TripSnapshot {
  name: string;
  revision: number;
  inviteCode: string;
  currencyConversion: CurrencyConversionSettings | null;
  people: Person[];
  billItems: BillItem[];
  settlements: IndividualSettlement[];
}

export class TripNotFoundError extends Error {
  constructor() {
    super(usesTripInvites ? "This device needs an invitation to open the trip." : "Trip not found.");
    this.name = "TripNotFoundError";
  }
}

let sessionRequest: Promise<void> | undefined;

function ensureSession() {
  sessionRequest ??= (async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session) {
      const result = await supabase.auth.signInAnonymously();
      if (result.error) throw result.error;
    }
  })().finally(() => {
    sessionRequest = undefined;
  });
  return sessionRequest;
}

function parsePersonSplits(raw: Json): PersonSplit[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const entries = raw.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const { personId, amount } = item;
    return typeof personId === "string" && typeof amount === "number" ? [{ personId, amount }] : [];
  });
  return entries.length ? entries : undefined;
}

function mapBill(row: LedgerBill, sharedWith = row.shared_with): BillItem {
  return {
    id: row.id,
    description: row.description,
    amount: row.amount,
    currency: row.currency,
    paidBy: row.paid_by,
    date: row.expense_date ?? row.date,
    sharedWith,
    personSplits: parsePersonSplits(row.person_splits),
    splitMode: row.split_mode ?? undefined,
    splitPercents: row.split_percents ?? undefined,
    revision: row.revision,
  };
}

export function generateEventCode(): string {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return (100000 + (array[0] % 900000)).toString();
}

export async function createEvent(eventId: string, name: string) {
  if (!usesTripInvites) return codeTrips.createEvent(eventId, name);
  await ensureSession();
  const { error } = await supabase.rpc("chop_create_trip", { p_id: eventId, p_name: name });
  if (error) throw error;
}

export async function joinTrip(code: string) {
  if (!usesTripInvites) return codeTrips.joinTrip(code);
  await ensureSession();
  const { data, error } = await supabase.rpc("chop_join_trip", { p_code: code });
  if (error) throw error;
  return data;
}

export async function getTripSnapshot(eventId: string): Promise<TripSnapshot> {
  if (!usesTripInvites) {
    const trip = await codeTrips.getTripSnapshot(eventId);
    if (!trip) throw new TripNotFoundError();
    return trip;
  }
  await ensureSession();
  const { data, error } = await supabase.rpc("chop_get_trip", { p_id: eventId });
  if (error) throw error;
  if (!data) throw new TripNotFoundError();
  const trip = data as unknown as LedgerTrip;
  return {
    name: trip.name,
    revision: trip.revision,
    inviteCode: trip.inviteCode,
    currencyConversion: parseCurrencyConversion(trip.currencyConversion),
    billItems: trip.bills.map((bill) => mapBill(bill)),
    people: trip.people.map((person) => ({
      id: person.id,
      name: person.name,
      avatarSeed: person.avatar_seed,
      archived: Boolean(person.archived_at),
    })),
    settlements: trip.payments,
  };
}

export async function updateEvent(eventId: string, name: string) {
  if (!usesTripInvites) return codeTrips.updateEvent(eventId, name);
  const { error } = await supabase.rpc("chop_rename_trip", { p_id: eventId, p_name: name });
  if (error) throw error;
}

export async function savePeople(eventId: string, people: Person[], create: boolean) {
  if (!usesTripInvites) return codeTrips.savePeople(eventId, people, create);
  const { error } = await supabase.rpc("chop_save_people", {
    p_id: eventId,
    p_people: people.map((person) => ({ id: person.id, name: person.name, avatar_seed: person.avatarSeed })),
    p_create: create,
  });
  if (error) throw error;
}

export async function changeParticipant(eventId: string, participantId: string, restore: boolean) {
  if (!usesTripInvites) {
    if (restore) throw new Error("Participant archives require the membership API.");
    return codeTrips.deleteParticipant(eventId, participantId);
  }
  const { data, error } = await supabase.rpc("chop_change_participant", {
    p_id: eventId, p_person: participantId, p_restore: restore,
  });
  if (error) throw error;
  return data;
}

export async function saveBill(eventId: string, item: BillItem, editing: boolean) {
  if (!usesTripInvites) return codeTrips.saveBill(eventId, item, editing);
  const payload = { ...item, date: getLocalDateKey(item.date) } satisfies Json;
  const { data, error } = await supabase.rpc("chop_save_bill", {
    p_id: eventId,
    p_item: payload,
    p_bill_revision: editing ? item.revision ?? 0 : undefined,
  });
  if (error) throw error;
  return mapBill(data as unknown as LedgerBill, item.sharedWith);
}

export async function deleteBillItem(eventId: string, billId: string) {
  if (!usesTripInvites) return codeTrips.deleteBill(eventId, billId);
  const { error } = await supabase.rpc("chop_delete_bill", { p_id: eventId, p_bill: billId });
  if (error) throw error;
}

export async function updateEventCurrencyConversion(eventId: string, revision: number, settings: CurrencyConversionSettings | null) {
  if (!usesTripInvites) return codeTrips.updateConversion(eventId, settings);
  const { error } = await supabase.rpc("chop_save_conversion", {
    p_id: eventId,
    p_revision: revision,
    p_settings: settings,
  });
  if (error) throw error;
}

export async function addSettlement(
  eventId: string,
  revision: number,
  payment: { requestId: string; fromPersonId: string; toPersonId: string; currency: string; amount: number },
) {
  if (!usesTripInvites) return codeTrips.addSettlement(eventId, payment);
  const { data, error } = await supabase.rpc("chop_record_payment", {
    p_id: eventId,
    p_revision: revision,
    p_request: payment.requestId,
    p_from: payment.fromPersonId,
    p_to: payment.toPersonId,
    p_currency: payment.currency,
    p_amount: payment.amount,
  });
  if (error) throw error;
  return data as unknown as IndividualSettlement;
}

export async function removeSettlement(eventId: string, settlementId: string) {
  if (!usesTripInvites) return codeTrips.removeSettlement(eventId, settlementId);
  const { error } = await supabase.rpc("chop_undo_payment", { p_id: eventId, p_payment: settlementId });
  if (error) throw error;
}

export function isConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "40001";
}
