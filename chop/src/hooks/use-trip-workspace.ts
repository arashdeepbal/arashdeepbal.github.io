import { useCallback, useEffect, useRef, useState } from "react";
import type { BillItem, Person } from "@/types";
import type { CurrencyConversionSettings } from "@/lib/currency-conversion";
import { calculateDebtGroups } from "@/lib/calculate-debt-groups";
import {
  addSettlement,
  changeParticipant,
  deleteBillItem,
  getTripSnapshot,
  isConflict,
  removeSettlement as undoPayment,
  saveBill,
  savePeople,
  TripNotFoundError,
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

export function useTripWorkspace(eventId: string | undefined) {
  const [state, setState] = useState<{ id: string; trip: TripSnapshot }>();
  const [loadStatus, setLoadStatus] = useState<TripLoadStatus>("loading");
  const [loadError, setLoadError] = useState<TripLoadError>(null);
  const requestVersion = useRef(0);
  const snapshot = state?.id === eventId ? state?.trip : undefined;

  const requireEventId = () => {
    if (!eventId) throw new TripNotFoundError();
    return eventId;
  };

  const applyTrip = useCallback((id: string, trip: TripSnapshot) => {
    setState((current) => current?.id === id && current.trip.revision > trip.revision
      ? current
      : { id, trip });
  }, []);

  const loadTrip = useCallback(async () => {
    const generation = ++requestVersion.current;
    setLoadStatus("loading");
    setLoadError(null);
    try {
      if (!eventId) throw new TripNotFoundError();
      const trip = await getTripSnapshot(eventId);
      if (generation !== requestVersion.current) return;
      applyTrip(eventId, trip);
      setLoadStatus("ready");
    } catch (error) {
      if (generation !== requestVersion.current) return;
      setLoadError(error instanceof TripNotFoundError ? "not-found" : "unavailable");
      setLoadStatus("error");
    }
  }, [applyTrip, eventId]);

  useEffect(() => {
    void loadTrip();
    return () => { requestVersion.current += 1; };
  }, [loadTrip]);

  const refresh = useCallback(async () => {
    if (!eventId) return;
    const generation = requestVersion.current;
    try {
      const trip = await getTripSnapshot(eventId);
      if (requestVersion.current === generation) applyTrip(eventId, trip);
    } catch {
      // A transient refresh failure leaves the current view usable.
    }
  }, [applyTrip, eventId]);

  useEffect(() => {
    if (loadStatus !== "ready") return;
    const refreshOnResume = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshOnResume);
    window.addEventListener("focus", refreshOnResume);
    return () => {
      document.removeEventListener("visibilitychange", refreshOnResume);
      window.removeEventListener("focus", refreshOnResume);
    };
  }, [loadStatus, refresh]);

  const updateSnapshot = (update: (trip: TripSnapshot) => TripSnapshot) => {
    setState((current) => current?.id === eventId && current
      ? { id: current.id, trip: update(current.trip) }
      : current);
  };

  const addPerson = async (person: Person) => {
    await savePeople(requireEventId(), [person], true);
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.some((entry) => entry.id === person.id) ? trip.people : [...trip.people, person],
    }));
    void refresh();
  };

  const saveInitialParticipants = async (people: Person[]) => {
    await savePeople(requireEventId(), people, true);
    updateSnapshot((trip) => ({
      ...trip,
      people: [...trip.people, ...people.filter((person) => !trip.people.some((entry) => entry.id === person.id))],
    }));
    void refresh();
  };

  const removePerson = async (personId: string) => {
    const result = await changeParticipant(requireEventId(), personId, false);
    updateSnapshot((trip) => ({
      ...trip,
      people: result === "archived"
        ? trip.people.map((person) => person.id === personId ? { ...person, archived: true } : person)
        : trip.people.filter((person) => person.id !== personId),
    }));
    void refresh();
    return result;
  };

  const restorePerson = async (personId: string) => {
    await changeParticipant(requireEventId(), personId, true);
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.map((person) => person.id === personId ? { ...person, archived: false } : person),
    }));
    void refresh();
  };

  const updatePerson = async (person: Person) => {
    await savePeople(requireEventId(), [person], false);
    updateSnapshot((trip) => ({
      ...trip,
      people: trip.people.map((entry) => entry.id === person.id
        ? { ...entry, name: person.name, avatarSeed: person.avatarSeed }
        : entry),
    }));
    void refresh();
  };

  const persistBill = async (item: BillItem, editing: boolean) => {
    try {
      const saved = await saveBill(requireEventId(), item, editing);
      updateSnapshot((trip) => ({
        ...trip,
        billItems: trip.billItems.some((bill) => bill.id === saved.id)
          ? trip.billItems.map((bill) => bill.id === saved.id ? saved : bill)
          : [...trip.billItems, saved],
      }));
      void refresh();
    } catch (error) {
      if (isConflict(error)) void refresh();
      throw error;
    }
  };

  const removeBill = async (billId: string) => {
    await deleteBillItem(requireEventId(), billId);
    updateSnapshot((trip) => ({ ...trip, billItems: trip.billItems.filter((bill) => bill.id !== billId) }));
    void refresh();
  };

  const updateCurrencyConversion = async (settings: CurrencyConversionSettings | null, revision: number) => {
    try {
      await updateEventCurrencyConversion(requireEventId(), revision, settings);
      updateSnapshot((trip) => ({ ...trip, currencyConversion: settings }));
      void refresh();
    } catch (error) {
      if (isConflict(error)) void refresh();
      throw error;
    }
  };

  const settleDebt = async (payment: PaymentRequest) => {
    const id = requireEventId();
    const generation = requestVersion.current;
    const latest = await getTripSnapshot(id);
    if (requestVersion.current === generation) applyTrip(id, latest);
    const recorded = latest.settlements.find((entry) => entry.id === payment.requestId);
    if (recorded) return recorded;
    const proposed = calculateDebtGroups(latest)
      .find((debt) => debt.fromPerson === payment.fromPersonId && debt.toPerson === payment.toPersonId)
      ?.amounts.find((amount) => amount.currency === payment.currency)?.amount;
    if (proposed !== payment.displayedBalance || payment.amount <= 0 || payment.amount > proposed) {
      throw new BalanceChangedError();
    }
    try {
      const saved = await addSettlement(id, latest.revision, payment);
      updateSnapshot((trip) => ({
        ...trip,
        settlements: trip.settlements.some((entry) => entry.id === saved.id) ? trip.settlements : [...trip.settlements, saved],
      }));
      void refresh();
      return saved;
    } catch (error) {
      if (isConflict(error)) {
        void refresh();
        throw new BalanceChangedError();
      }
      throw error;
    }
  };

  const removeSettlement = async (settlementId: string) => {
    await undoPayment(requireEventId(), settlementId);
    updateSnapshot((trip) => ({
      ...trip,
      settlements: trip.settlements.filter((payment) => payment.id !== settlementId),
    }));
    void refresh();
  };

  return {
    people: snapshot?.people ?? EMPTY_PEOPLE,
    billItems: snapshot?.billItems ?? EMPTY_BILLS,
    settlements: snapshot?.settlements ?? EMPTY_PAYMENTS,
    eventName: snapshot?.name ?? "",
    setEventName: (name: string) => {
      updateSnapshot((trip) => ({ ...trip, name }));
      void refresh();
    },
    inviteCode: snapshot?.inviteCode ?? "",
    currencyConversion: snapshot?.currencyConversion ?? null,
    revision: snapshot?.revision ?? 0,
    loadStatus,
    loadError,
    reload: loadTrip,
    addPerson,
    saveInitialParticipants,
    removePerson,
    restorePerson,
    updatePerson,
    addBill: (item: BillItem) => persistBill(item, false),
    updateBill: (item: BillItem) => persistBill(item, true),
    updateCurrencyConversion,
    removeBill,
    settleDebt,
    removeSettlement,
  };
}
