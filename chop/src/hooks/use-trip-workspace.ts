import { useCallback, useEffect, useRef, useState } from "react";
import type { BillItem, Person } from "@/types";
import type { CurrencyConversionSettings } from "@/lib/currency-conversion";
import { calculateDebtGroups } from "@/lib/calculate-debt-groups";
import {
  addSettlement,
  deleteParticipant,
  deleteBillItem,
  getTripSnapshot,
  isConflict,
  removeSettlement as undoPayment,
  saveBill,
  savePeople,
  setParticipantArchived,
  TripNotFoundError,
  updateEvent,
  updateEventCurrencyConversion,
  type TripSnapshot,
} from "@/services/database";

type TripLoadStatus = "loading" | "ready" | "error";
type TripLoadError = "not-found" | "unavailable" | null;

export interface PaymentRequest {
  requestId: string;
  fromPersonId: string;
  toPersonId: string;
  currency: string;
  amount: number;
  displayedBalance: number;
}

export class BalanceChangedError extends Error {
  constructor() {
    super("The balance changed. Review the latest amount before recording a payment.");
    this.name = "BalanceChangedError";
  }
}

const EMPTY_PEOPLE: TripSnapshot["people"] = [];
const EMPTY_BILLS: TripSnapshot["billItems"] = [];
const EMPTY_PAYMENTS: TripSnapshot["settlements"] = [];
const TRIP_REFRESH_INTERVAL_MS = 60_000;

export function useTripWorkspace(eventId: string | undefined) {
  const [state, setState] = useState<{ id: string; trip: TripSnapshot }>();
  const [loadStatus, setLoadStatus] = useState<TripLoadStatus>("loading");
  const [loadError, setLoadError] = useState<TripLoadError>(null);
  const requestVersion = useRef(0);
  const tripActivity = useRef<{ pendingWrites: number; refresh?: symbol }>({ pendingWrites: 0 });
  const snapshot = state?.id === eventId ? state?.trip : undefined;
  const hasSnapshot = Boolean(snapshot);

  const requireEventId = () => {
    if (!eventId) throw new TripNotFoundError();
    return eventId;
  };

  const loadTrip = useCallback(async () => {
    const generation = ++requestVersion.current;
    tripActivity.current = { pendingWrites: 0 };
    setLoadStatus("loading");
    setLoadError(null);
    try {
      if (!eventId) throw new TripNotFoundError();
      const trip = await getTripSnapshot(eventId);
      if (generation !== requestVersion.current) return;
      setState({ id: eventId, trip });
      setLoadStatus("ready");
    } catch (error) {
      if (generation !== requestVersion.current) return;
      const missing = error instanceof TripNotFoundError;
      if (!missing) console.error("Error loading trip data:", error);
      setLoadError(missing ? "not-found" : "unavailable");
      setLoadStatus("error");
    }
  }, [eventId]);

  useEffect(() => {
    void loadTrip();
    return () => { requestVersion.current += 1; };
  }, [loadTrip]);

  const refresh = useCallback(async () => {
    const activity = tripActivity.current;
    if (!eventId || activity.pendingWrites || activity.refresh) return;
    const generation = requestVersion.current;
    const request = Symbol();
    activity.refresh = request;
    try {
      const trip = await getTripSnapshot(eventId);
      if (requestVersion.current !== generation || activity.refresh !== request) return;
      setState((current) => current?.id === eventId ? { id: eventId, trip } : current);
    } catch {
      // A transient refresh failure leaves the current view usable.
    } finally {
      if (activity.refresh === request) activity.refresh = undefined;
    }
  }, [eventId]);

  useEffect(() => {
    if (loadStatus !== "ready" || !hasSnapshot) return;
    const refreshWhileVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(refreshWhileVisible, TRIP_REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", refreshWhileVisible);
    window.addEventListener("focus", refreshWhileVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhileVisible);
      window.removeEventListener("focus", refreshWhileVisible);
    };
  }, [loadStatus, refresh, hasSnapshot]);

  const writeTrip = async <T,>(write: () => Promise<T>): Promise<T> => {
    const activity = tripActivity.current;
    const generation = requestVersion.current;
    activity.pendingWrites++;
    activity.refresh = undefined;
    try {
      return await write();
    } finally {
      activity.pendingWrites--;
      if (!activity.pendingWrites && requestVersion.current === generation) void refresh();
    }
  };

  const updateSnapshot = (update: (trip: TripSnapshot) => TripSnapshot) => {
    setState((current) => current?.id === eventId && current
      ? { id: current.id, trip: update(current.trip) }
      : current);
  };

  const addPerson = (person: Person) => writeTrip(async () => {
    await savePeople(requireEventId(), [person], true);
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.some((entry) => entry.id === person.id) ? trip.people : [...trip.people, person],
    }));
  });

  const saveInitialParticipants = (people: Person[]) => writeTrip(async () => {
    await savePeople(requireEventId(), people, true);
    updateSnapshot((trip) => ({
      ...trip,
      people: [...trip.people, ...people.filter((person) => !trip.people.some((entry) => entry.id === person.id))],
    }));
  });

  const removePerson = (personId: string) => writeTrip(async () => {
    await deleteParticipant(requireEventId(), personId);
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.filter((person) => person.id !== personId),
    }));
  });

  const setPersonArchived = (personId: string, archived: boolean) => writeTrip(async () => {
    const generation = requestVersion.current;
    await setParticipantArchived(requireEventId(), personId, archived);
    if (requestVersion.current !== generation) return;
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.map((person) => person.id === personId ? { ...person, archived } : person),
    }));
  });

  const updatePerson = (person: Person) => writeTrip(async () => {
    await savePeople(requireEventId(), [person], false);
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.map((entry) => entry.id === person.id
        ? { ...entry, name: person.name, avatarSeed: person.avatarSeed }
        : entry),
    }));
  });

  const persistBill = (item: BillItem, editing: boolean) => writeTrip(async () => {
    const saved = await saveBill(requireEventId(), item, editing);
    updateSnapshot((trip) => ({
      ...trip,
      billItems: trip.billItems.some((bill) => bill.id === saved.id)
        ? trip.billItems.map((bill) => bill.id === saved.id ? saved : bill)
        : [...trip.billItems, saved],
    }));
  });

  const removeBill = (billId: string) => writeTrip(async () => {
    await deleteBillItem(requireEventId(), billId);
    updateSnapshot((trip) => ({ ...trip, billItems: trip.billItems.filter((bill) => bill.id !== billId) }));
  });

  const updateCurrencyConversion = (settings: CurrencyConversionSettings | null) => writeTrip(async () => {
    await updateEventCurrencyConversion(requireEventId(), settings);
    updateSnapshot((trip) => ({ ...trip, currencyConversion: settings }));
  });

  const settleDebt = (payment: PaymentRequest) => writeTrip(async () => {
    const id = requireEventId();
    const generation = requestVersion.current;
    const latest = await getTripSnapshot(id);
    if (requestVersion.current === generation) setState({ id, trip: latest });
    const recorded = latest.settlements.find((entry) => entry.id === payment.requestId);
    if (recorded) return recorded;
    const proposed = calculateDebtGroups(latest)
      .find((debt) => debt.fromPerson === payment.fromPersonId && debt.toPerson === payment.toPersonId)
      ?.amounts.find((amount) => amount.currency === payment.currency)?.amount;
    if (proposed !== payment.displayedBalance || payment.amount <= 0 || payment.amount > proposed) {
      throw new BalanceChangedError();
    }
    try {
      const saved = await addSettlement(id, payment);
      updateSnapshot((trip) => ({
        ...trip,
        settlements: trip.settlements.some((entry) => entry.id === saved.id) ? trip.settlements : [...trip.settlements, saved],
      }));
      return saved;
    } catch (error) {
      if (isConflict(error)) throw new BalanceChangedError();
      throw error;
    }
  });

  const removeSettlement = (settlementId: string) => writeTrip(async () => {
    await undoPayment(requireEventId(), settlementId);
    updateSnapshot((trip) => ({
      ...trip,
      settlements: trip.settlements.filter((payment) => payment.id !== settlementId),
    }));
  });

  const renameTrip = (name: string) => writeTrip(async () => {
    await updateEvent(requireEventId(), name);
    updateSnapshot((trip) => ({ ...trip, name }));
  });

  return {
    people: snapshot?.people ?? EMPTY_PEOPLE,
    participantArchiveAvailable: snapshot?.participantArchiveAvailable ?? false,
    billItems: snapshot?.billItems ?? EMPTY_BILLS,
    settlements: snapshot?.settlements ?? EMPTY_PAYMENTS,
    eventName: snapshot?.name ?? "",
    renameTrip,
    currencyConversion: snapshot?.currencyConversion ?? null,
    loadStatus,
    loadError,
    reload: loadTrip,
    addPerson,
    saveInitialParticipants,
    removePerson,
    setPersonArchived,
    updatePerson,
    addBill: (item: BillItem) => persistBill(item, false),
    updateBill: (item: BillItem) => persistBill(item, true),
    updateCurrencyConversion,
    removeBill,
    settleDebt,
    removeSettlement,
  };
}
