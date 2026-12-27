import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { IconPlus } from "@/components/icons/app-icons";
import { toast } from "@/lib/app-toast";
import { Person, BillItem } from "@/types";
import { ParticipantFormSheet } from "@/components/ParticipantFormSheet";
import { ParticipantOnboardingForm } from "@/components/ParticipantOnboardingForm";
import { createParticipantDraft } from "@/lib/participant-draft";
import { TripEditSheet } from "@/components/TripEditSheet";
import { TripAccessOnboarding } from "@/components/TripAccessOnboarding";
import ParticipantsManager from "@/components/ParticipantsManager";
import BillItemsManager from "@/components/BillItemsManager";
import BillSummary from "@/components/BillSummary";
import ExpenseHistory from "@/components/ExpenseHistory";
import MoreTabPanel from "@/components/MoreTabPanel";
import TripBottomNav, { type TripNavSection } from "@/components/TripBottomNav";
import { TripPageHeader } from "@/components/TripPageHeader";
import { IllustratedState } from "@/components/IllustratedState";
import {
  FloatingActionButton,
  TripFloatingActionBar,
} from "@/components/trip-floating-action-bar";
import { isConflict, TripAmountPrecisionError } from "@/services/database";
import { usesTripInvites } from "@/lib/trip-access-mode";
import { useTripWorkspace, type PaymentRequest } from "@/hooks/use-trip-workspace";
import {
  forgetRecentTrip,
  rememberRecentTrip,
} from "@/lib/recent-trips";

const TRIP_PAGE_TITLES: Record<Exclude<TripNavSection, "participants">, string> = {
  bill: "Add a bill",
  summary: "Summary",
  history: "History",
  more: "Your trip",
};

const TRIP_NAV_ORDER: TripNavSection[] = [
  "bill",
  "summary",
  "participants",
  "history",
  "more",
];

function scrollTripPageToTop() {
  window.scrollTo({ top: 0, left: 0, behavior: "auto" });
}

export default function Index() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const { state: navigationState } = useLocation();
  const {
    people,
    billItems,
    settlements,
    eventName,
    setEventName,
    currencyConversion,
    inviteCode,
    loadStatus,
    loadError,
    reload,
    addPerson,
    saveInitialParticipants,
    removePerson,
    updatePerson,
    restorePerson,
    addBill,
    updateBill,
    removeBill,
    settleDebt,
    removeSettlement,
  } = useTripWorkspace(eventId);
  /** Local-only list before setup is finished when the trip has no saved participants. */
  const [pendingPeople, setPendingPeople] = useState<Person[]>(() => [
    createParticipantDraft(),
  ]);
  const [savingPendingParticipants, setSavingPendingParticipants] = useState(false);
  const [showTripAccessOnboarding, setShowTripAccessOnboarding] = useState(false);
  /** Default for new line items: stored `value` in `BILL_CURRENCIES` (e.g. `$` for USD). */
  const activeCurrency = "$";
  const [navSection, setNavSection] = useState<TripNavSection>(() => navigationState?.section === "summary" ? "summary" : "bill");
  const [navDirection, setNavDirection] = useState<"forward" | "backward">(
    "forward",
  );
  /** Summary tab: at least one debtor line (for page title "Who owes who"). */
  const [summaryHasDebtEntries, setSummaryHasDebtEntries] = useState(false);
  /** Add-participant "sub-page" on Participants tab */
  const [participantsAddView, setParticipantsAddView] = useState(false);
  /** Edit-participant sub-page (trip participants tab) */
  const [participantsEditParticipantId, setParticipantsEditParticipantId] = useState<
    string | null
  >(null);
  const [tripEditSheetOpen, setTripEditSheetOpen] = useState(false);
  const [editingBillItemId, setEditingBillItemId] = useState<string | null>(null);
  const [tripHeaderCompact, setTripHeaderCompact] = useState(false);
  const tripHeaderSentinelRef = useRef<HTMLDivElement>(null);

  const participantIdsWithActivity = new Set([
    ...billItems.flatMap((item) => [item.paidBy, ...item.sharedWith, ...(item.personSplits ?? []).map((split) => split.personId)]),
    ...settlements.flatMap((payment) => [payment.from_person_id, payment.to_person_id]),
  ].filter((id): id is string => id !== null));
  const showParticipantOnboarding = loadStatus === "ready" && people.length === 0;
  const showEmptyBillAction =
    billItems.length === 0 &&
    settlements.length === 0 &&
    (navSection === "summary" || navSection === "history");

  const tripPersonToEdit = participantsEditParticipantId
    ? people.find((p) => p.id === participantsEditParticipantId)
    : undefined;

  const tripPageTitle =
    navSection === "participants"
      ? `Participants (${people.length})`
      : navSection === "bill" && editingBillItemId
        ? "Edit expense"
        : navSection === "summary" && summaryHasDebtEntries
          ? "Who owes who"
          : TRIP_PAGE_TITLES[navSection];

  useLayoutEffect(() => {
    scrollTripPageToTop();
  }, [eventId, navSection]);

  const handleNavSectionChange = (section: TripNavSection) => {
    scrollTripPageToTop();
    setTripHeaderCompact(false);
    if (section === navSection) return;
    setNavDirection(
      TRIP_NAV_ORDER.indexOf(section) > TRIP_NAV_ORDER.indexOf(navSection)
        ? "forward"
        : "backward",
    );
    setNavSection(section);
  };

  useEffect(() => {
    if (
      !eventId ||
      loadStatus !== "ready" ||
      showParticipantOnboarding ||
      showTripAccessOnboarding ||
      !("IntersectionObserver" in window)
    ) {
      setTripHeaderCompact(false);
      return;
    }

    const sentinel = tripHeaderSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => setTripHeaderCompact(entry.intersectionRatio < 1),
      { threshold: 1 },
    );
    observer.observe(sentinel);

    return () => observer.disconnect();
  }, [
    eventId,
    loadStatus,
    showParticipantOnboarding,
    showTripAccessOnboarding,
  ]);

  useEffect(() => {
    if (people.length > 0) {
      setPendingPeople([]);
    }
  }, [people.length]);

  useEffect(() => {
    if (loadStatus !== "ready" || !eventId || !eventName.trim()) return;
    rememberRecentTrip(eventId, eventName);
    document.title = `${eventName} · Chop Chop!`;
    return () => {
      document.title = "Chop Chop! - Split Your Bills Easily";
    };
  }, [eventId, eventName, loadStatus]);

  useEffect(() => {
    if (loadStatus === "error" && loadError === "not-found" && eventId) {
      forgetRecentTrip(eventId);
    }
  }, [eventId, loadError, loadStatus]);

  useEffect(() => {
    if (showParticipantOnboarding && pendingPeople.length === 0) {
      setPendingPeople([createParticipantDraft()]);
    }
  }, [showParticipantOnboarding, pendingPeople.length]);

  useEffect(() => {
    if (navSection !== "participants") {
      setParticipantsAddView(false);
      setParticipantsEditParticipantId(null);
    }
    if (navSection !== "summary") {
      setSummaryHasDebtEntries(false);
    }
    if (navSection !== "more") {
      setTripEditSheetOpen(false);
    }
    if (navSection !== "bill") {
      setEditingBillItemId(null);
    }
  }, [navSection]);

  useEffect(() => {
    if (
      participantsEditParticipantId &&
      !people.some((p) => p.id === participantsEditParticipantId)
    ) {
      setParticipantsEditParticipantId(null);
    }
  }, [people, participantsEditParticipantId]);

  const handleAddPerson = async (person: Person) => {
    try {
      await addPerson(person);
    } catch (error) {
      console.error("Error adding participant:", error);
      toast.error("Failed to add participant", { id: "participant-add" });
      throw error;
    }
  };

  const handleRemovePerson = async (personId: string) => {
    try {
      const result = await removePerson(personId);
      toast.success(result === "archived" ? "Participant archived" : "Participant deleted");
    } catch (error) {
      toast.error("Couldn’t remove the participant");
      throw error;
    }
  };

  const handleRestorePerson = async (personId: string) => {
    try {
      await restorePerson(personId);
      toast.success("Participant restored");
    } catch (error) {
      toast.error("Couldn’t restore the participant");
      throw error;
    }
  };

  const handleUpdatePerson = async (person: Person) => {
    if (people.length === 0) {
      setPendingPeople((prev) => prev.map((p) => (p.id === person.id ? person : p)));
      toast.success("Participant updated", { id: "participant-update" });
      return;
    }
    try {
      await updatePerson(person);
      toast.success("Participant updated", { id: "participant-update" });
    } catch (error) {
      console.error("Error updating participant:", error);
      toast.error("Failed to update participant", { id: "participant-update" });
      throw error;
    }
  };

  const handleOnboardingCreateTrip = async (confirmedPeople: Person[]) => {
    if (!eventId) return;
    const participantsToSave = confirmedPeople
      .map((person) => ({ ...person, name: person.name.trim() }))
      .filter((person) => person.name.length > 0);

    if (participantsToSave.length === 0) {
      toast.error("Add at least one participant to continue");
      return;
    }
    const normalizedNames = participantsToSave.map((person) =>
      person.name.toLowerCase(),
    );
    if (new Set(normalizedNames).size !== normalizedNames.length) {
      toast.error("Each participant needs a unique name");
      return;
    }

    setSavingPendingParticipants(true);
    try {
      await saveInitialParticipants(participantsToSave);
      setPendingPeople([]);
      setShowTripAccessOnboarding(true);
      toast.success("Participants saved.", { id: "participants-save" });
    } catch (error) {
      console.error("Error saving participants:", error);
      toast.error("Failed to save participants. Please try again.", {
        id: "participants-save",
      });
    } finally {
      setSavingPendingParticipants(false);
    }
  };

  const handleAddBillItem = async (item: BillItem) => {
    try {
      await addBill(item);
    } catch (error) {
      console.error('Error adding bill item:', error);
      toast.error(error instanceof TripAmountPrecisionError ? error.message : "Failed to add bill item", { id: "bill-save" });
      throw error;
    }
  };

  const handleRemoveBillItem = async (itemId: string) => {
    try {
      await removeBill(itemId);
    } catch (error) {
      console.error("Error removing bill item:", error);
      toast.error("Failed to remove bill item");
      throw error;
    }
  };

  const handleUpdateBillItem = async (item: BillItem) => {
    try {
      await updateBill(item);
      setEditingBillItemId(null);
      toast.success("Expense updated", { id: "expense-update" });
    } catch (error) {
      console.error("Error updating bill item:", error);
      toast.error(isConflict(error)
        ? "This bill changed. Review the latest version in History."
        : error instanceof TripAmountPrecisionError ? error.message : "Failed to update expense", { id: "expense-update" });
      throw error;
    }
  };

  const handleSettleIndividual = (payment: PaymentRequest) => settleDebt(payment);

  const handleRemoveSettlement = async (settlementId: string) => {
    try {
      await removeSettlement(settlementId);
    } catch (error) {
      console.error("Error removing settlement:", error);
      toast.error("Failed to undo settlement");
      throw error;
    }
  };

  if (loadStatus === "loading") {
    return (
      <div className="min-h-screen bg-card">
        <main className="app-page">
          <div className="flex flex-col items-center mb-8 py-4 space-y-3">
            <Skeleton className="h-9 w-48" />
          </div>
          <div className="space-y-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        </main>
      </div>
    );
  }

  if (loadStatus === "error") {
    const tripWasNotFound = loadError === "not-found";
    return (
      <div className="min-h-screen bg-card">
        <main className="app-page flex flex-col items-center justify-center text-center">
          <IllustratedState
            className="max-w-sm gap-4"
            illustration={
              tripWasNotFound ? (
                <img
                  src={`${import.meta.env.BASE_URL}illustrations/trip-invite-needed.webp`}
                  alt=""
                  width={180}
                  height={180}
                  className="empty-state-illustration"
                  decoding="async"
                />
              ) : undefined
            }
            title={tripWasNotFound ? (usesTripInvites ? "Trip invitation needed" : "Trip not found") : "Couldn’t load this trip"}
            titleAs="h1"
            description={
              tripWasNotFound
                ? (usesTripInvites
                  ? "Use an invitation from someone on the trip to open it on this device."
                  : "Check the trip link or six-digit code and try again.")
                : "Check your connection and try again. No trip information was changed."
            }
            actions={
              <>
              <Button type="button" onClick={() => navigate(tripWasNotFound ? "/?join=1" : "/", { replace: true })}>
                {tripWasNotFound ? (usesTripInvites ? "Use an invitation" : "Join a trip") : "Go to home"}
              </Button>
              <Button type="button" variant="outline" onClick={() => void reload()}>
                Try again
              </Button>
              </>
            }
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-card">
      <main
        className={
          showParticipantOnboarding || showTripAccessOnboarding
            ? "app-page"
            : "app-page pt-4"
        }
      >
        {showParticipantOnboarding ? (
          <>
            <div className="w-full space-y-6">
              <IllustratedState
                as="header"
                className="gap-3"
                illustration={
                  <img
                    src={`${import.meta.env.BASE_URL}illustrations/participants.webp`}
                    alt=""
                    width={180}
                    height={180}
                    className="empty-state-illustration"
                    decoding="async"
                  />
                }
                title="Add participants"
                titleAs="h1"
              />
              <ParticipantOnboardingForm
                people={pendingPeople}
                onPeopleChange={setPendingPeople}
                onCreateTrip={handleOnboardingCreateTrip}
                saving={savingPendingParticipants}
              />
            </div>
          </>
        ) : showTripAccessOnboarding && eventId ? (
          <TripAccessOnboarding
            inviteCode={inviteCode}
            tripName={eventName}
            onContinue={() => setShowTripAccessOnboarding(false)}
          />
        ) : (
          <>
            {eventId && (
              <>
                <div
                  ref={tripHeaderSentinelRef}
                  className="-mb-px h-px w-full"
                  aria-hidden
                />
                <TripPageHeader
                  tripName={eventName}
                  title={tripPageTitle}
                  compact={tripHeaderCompact}
                />
              </>
            )}
            <div
              key={navSection}
              data-direction={navDirection}
              className={
                navSection === "participants" ||
                showEmptyBillAction
                  ? "trip-tab-enter pb-[calc(3.5rem+6.5rem+var(--safe-area-bottom))]"
                  : "trip-tab-enter pb-[calc(3.5rem+var(--safe-area-bottom))]"
              }
            >
              {eventId && navSection === "bill" && (
                <div className="space-y-6">
                  <BillItemsManager
                    key={`${eventId}:${editingBillItemId ?? "new"}`}
                    people={people}
                    billItems={billItems}
                    tripId={eventId}
                    activeCurrency={activeCurrency}
                    onAddItem={handleAddBillItem}
                    editingItem={
                      editingBillItemId
                        ? billItems.find((item) => item.id === editingBillItemId) ?? null
                        : null
                    }
                    onUpdateItem={handleUpdateBillItem}
                    onCancelEdit={() => setEditingBillItemId(null)}
                  />
                </div>
              )}

              {eventId && navSection === "summary" && (
                <div className="space-y-6">
                  <BillSummary
                    tripName={eventName}
                    currencyConversion={currencyConversion}
                    billItems={billItems}
                    people={people}
                    settlements={settlements}
                    onOpenCurrencyConversion={() =>
                      navigate(`/bill/${eventId}/currency-conversion`)
                    }
                    onSettleIndividual={handleSettleIndividual}
                    onRemoveSettlement={handleRemoveSettlement}
                    onDebtSplitsChange={setSummaryHasDebtEntries}
                  />
                </div>
              )}

              {eventId && navSection === "participants" && (
                <div className="space-y-6">
                  <ParticipantsManager
                    mode="list"
                    people={people}
                    onAddPerson={handleAddPerson}
                    onRemovePerson={handleRemovePerson}
                    onRestorePerson={handleRestorePerson}
                    participantIdsWithActivity={participantIdsWithActivity}
                    onEditPerson={(p) => {
                      setParticipantsEditParticipantId(p.id);
                      setParticipantsAddView(false);
                    }}
                    emptyStateText="No one yet. Tap Add participant to get started."
                  />
                </div>
              )}

              {eventId && navSection === "history" && (
                <div className="space-y-6">
                  <ExpenseHistory
                    billItems={billItems}
                    people={people}
                    settlements={settlements}
                    onRemoveItem={handleRemoveBillItem}
                    onRemoveSettlement={handleRemoveSettlement}
                    onEditItem={(item) => {
                      setEditingBillItemId(item.id);
                      handleNavSectionChange("bill");
                    }}
                  />
                </div>
              )}

              {eventId && navSection === "more" && (
                <MoreTabPanel
                  inviteCode={inviteCode}
                  tripName={eventName}
                  people={people}
                  billItems={billItems}
                  settlements={settlements}
                  currencyConversion={currencyConversion}
                  onEditTrip={() => setTripEditSheetOpen(true)}
                  onExitTrip={() => navigate("/")}
                  onShowParticipants={() => handleNavSectionChange("participants")}
                  onShowHistory={() => handleNavSectionChange("history")}
                  onShowSummary={() => handleNavSectionChange("summary")}
                  onOpenCurrencyConversion={() =>
                    navigate(`/bill/${eventId}/currency-conversion`)
                  }
                />
              )}
            </div>

            {eventId &&
              (navSection === "participants" || showEmptyBillAction) && (
              <TripFloatingActionBar>
                  <FloatingActionButton
                    type="button"
                    onClick={() => {
                      if (navSection === "participants") {
                        setParticipantsAddView(true);
                        setParticipantsEditParticipantId(null);
                        return;
                      }
                      handleNavSectionChange("bill");
                    }}
                  >
                    <IconPlus className="h-5 w-5 shrink-0" />
                    {navSection === "participants"
                      ? "Add participant"
                      : "Add your first bill"}
                  </FloatingActionButton>
              </TripFloatingActionBar>
              )}

            {eventId && navSection === "participants" && (
              <>
                <ParticipantFormSheet
                  open={participantsAddView}
                  onOpenChange={setParticipantsAddView}
                  variant="add"
                  people={people}
                  onAddPerson={handleAddPerson}
                  notifyOnAdd
                />
                <ParticipantFormSheet
                  open={Boolean(participantsEditParticipantId && tripPersonToEdit)}
                  onOpenChange={(o) => {
                    if (!o) setParticipantsEditParticipantId(null);
                  }}
                  variant="edit"
                  people={people}
                  personToEdit={tripPersonToEdit ?? undefined}
                  onUpdatePerson={handleUpdatePerson}
                />
              </>
            )}

            {eventId && (
              <TripEditSheet
                open={tripEditSheetOpen}
                onOpenChange={setTripEditSheetOpen}
                eventId={eventId}
                tripName={eventName}
                onSaved={setEventName}
              />
            )}

            {eventId && (
              <TripBottomNav active={navSection} onChange={handleNavSectionChange} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
