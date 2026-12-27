import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { ArrowRight, Search, Undo2, X } from "lucide-react";
import { BillItem, Person } from "@/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Input } from "@/components/ui/input";
import { ConfirmBottomSheet } from "@/components/ConfirmBottomSheet";
import { IconBin, IconEdit } from "@/components/icons/app-icons";
import { IndividualSettlement } from "@/services/database";
import {
  formatCurrencyAmount,
  getCurrencyFractionDigits,
} from "@/lib/format-amount";
import { getCurrencyByValue } from "@/lib/currencies";
import { amountsEqually } from "@/lib/split-total-by-percents";
import { getLocalDateKey } from "@/lib/local-date-key";
import { ParticipantIdentity } from "@/components/ParticipantIdentity";
import { SectionHeading } from "@/components/section-heading";
import { toast } from "@/lib/app-toast";
import { REMOVED_PARTICIPANT_LABEL } from "@/lib/participant-avatar";
import { cn } from "@/lib/utils";
import { waitForMotion } from "@/lib/motion";
import { IllustratedState } from "@/components/IllustratedState";
import { HistoryParticipantFilter } from "@/components/HistoryParticipantFilter";
import { billIncludesParticipant, paymentIncludesParticipant } from "@/lib/participant-activity";

interface ExpenseHistoryProps {
  billItems: BillItem[];
  people: Person[];
  settlements: IndividualSettlement[];
  participantIds: string[];
  onParticipantIdsChange: (ids: string[]) => void;
  reviewingRemoval?: boolean;
  onRemoveItem?: (id: string) => void | Promise<void>;
  onRemoveSettlement?: (id: string) => void | Promise<void>;
  onEditItem?: (item: BillItem) => void;
}

interface HistoryItem {
  id: string;
  type: "expense" | "settlement";
  date: string;
  description: string;
  amount: number;
  currency: string;
  paidBy?: string | null;
  sharedWith?: string[];
  fromPerson?: string;
  toPerson?: string;
  personSplits?: Array<{
    personId: string;
    amount: number;
  }>;
  billItem?: BillItem;
  settlement?: IndividualSettlement;
}

const INITIAL_VISIBLE_DATE_GROUPS = 4;
const ENTRY_TYPE_FILTER_CLASS = "px-3 data-[state=on]:border-primary data-[state=on]:bg-primary/5 data-[state=on]:text-primary";
const ENTRY_TYPE_FILTERS = [
  { value: "expense", label: "Expenses" },
  { value: "settlement", label: "Payments" },
] as const;

/** Prefer stored splits; otherwise allocate the total with currency precision. */
function getDisplayPersonSplits(item: HistoryItem) {
  if (item.personSplits?.length) return item.personSplits;
  if (!item.sharedWith?.length) return null;
  return amountsEqually(
    item.amount,
    item.sharedWith,
    getCurrencyFractionDigits(item.currency),
  );
}

export default function ExpenseHistory({
  billItems,
  people,
  settlements,
  participantIds,
  onParticipantIdsChange,
  reviewingRemoval = false,
  onRemoveItem,
  onRemoveSettlement,
  onEditItem,
}: ExpenseHistoryProps) {
  const [expenseToDelete, setExpenseToDelete] = useState<HistoryItem | null>(null);
  const [settlementToUndo, setSettlementToUndo] = useState<HistoryItem | null>(null);
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [entryType, setEntryType] = useState<"all" | HistoryItem["type"]>("all");
  const [visibleDateGroups, setVisibleDateGroups] = useState(
    INITIAL_VISIBLE_DATE_GROUPS,
  );
  const filterRowRef = useRef<HTMLDivElement>(null);

  const getPersonNameById = useCallback(
    (id: string) =>
      people.find((person) => person.id === id)?.name ??
      REMOVED_PARTICIPANT_LABEL,
    [people],
  );

  const sortedItems = useMemo(() => {
    const items: HistoryItem[] = [
      ...billItems.map((item) => ({
        id: item.id,
        type: "expense" as const,
        date: item.date,
        description: item.description,
        amount: item.amount,
        currency: item.currency,
        paidBy: item.paidBy,
        sharedWith: item.sharedWith,
        personSplits: item.personSplits,
        billItem: item,
      })),
      ...settlements.map((settlement) => ({
        id: settlement.id,
        type: "settlement" as const,
        date: settlement.settled_at,
        description: `${getPersonNameById(settlement.from_person_id)} paid ${getPersonNameById(settlement.to_person_id)}`,
        amount: settlement.amount,
        currency: settlement.currency,
        fromPerson: settlement.from_person_id,
        toPerson: settlement.to_person_id,
        settlement,
      })),
    ];
    return items.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [billItems, getPersonNameById, settlements]);

  const selectedPeople = useMemo(
    () => people.filter((person) => participantIds.includes(person.id)),
    [participantIds, people],
  );
  const participantItems = useMemo(() => {
    if (selectedPeople.length === 0) return sortedItems;
    return sortedItems.filter(({ billItem, settlement }) => selectedPeople.some(({ id }) =>
      (billItem && billIncludesParticipant(billItem, id))
      || (settlement && paymentIncludesParticipant(settlement, id))
    ));
  }, [selectedPeople, sortedItems]);
  const showHistorySearch = sortedItems.length > 0;
  const filtersActive = entryType !== "all" || selectedPeople.length > 0 || query.trim() !== "";
  const noLinkedEntries = selectedPeople.length > 0 && participantItems.length === 0;
  const reviewedParticipant = reviewingRemoval && selectedPeople.length === 1 ? selectedPeople[0] : undefined;

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return participantItems.filter((item) => {
      if (entryType !== "all" && item.type !== entryType) return false;
      if (!normalizedQuery) return true;
      const involvedPeople =
        item.type === "settlement"
          ? [item.fromPerson, item.toPerson]
          : [item.paidBy, ...(item.sharedWith ?? []), ...(item.personSplits ?? []).map((split) => split.personId)];
      const currency = getCurrencyByValue(item.currency);
      const searchableText = [
        item.description,
        item.currency,
        currency?.iso,
        currency?.fullName,
        currency?.symbol,
        ...involvedPeople
          .filter((personId): personId is string => Boolean(personId))
          .map(getPersonNameById),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return searchableText.includes(normalizedQuery);
    });
  }, [entryType, getPersonNameById, query, participantItems]);

  const groupedItems = useMemo(() => {
    const groups = new Map<string, HistoryItem[]>();
    for (const item of filteredItems) {
      const date = getLocalDateKey(item.date);
      const dateItems = groups.get(date) ?? [];
      dateItems.push(item);
      groups.set(date, dateItems);
    }
    return [...groups.entries()];
  }, [filteredItems]);

  useEffect(() => {
    setVisibleDateGroups(INITIAL_VISIBLE_DATE_GROUPS);
  }, [entryType, participantIds, query]);

  useLayoutEffect(() => {
    if (filterRowRef.current) filterRowRef.current.scrollLeft = 0;
  }, [entryType, participantIds]);

  useEffect(() => {
    if (!showHistorySearch) setQuery("");
  }, [showHistorySearch]);

  if (selectedPeople.length === 0 && !showHistorySearch) {
    return (
      <IllustratedState
        className="gap-4 py-10"
        illustration={
          <img
            src={`${import.meta.env.BASE_URL}illustrations/history-empty.webp`}
            alt=""
            width={180}
            height={180}
            className="empty-state-illustration"
            decoding="async"
          />
        }
        description="Your trip history will appear after you add your first bill."
      />
    );
  }

  const visibleGroups = groupedItems.slice(0, visibleDateGroups);
  const clearFilters = () => {
    setEntryType("all");
    setQuery("");
    if (participantIds.length > 0) onParticipantIdsChange([]);
  };
  const entryTypeFilters = (
    <ToggleGroup
      key="entry-type"
      type="single"
      aria-label="Filter history by entry type"
      value={entryType === "all" ? "" : entryType}
      onValueChange={(value) => {
        if (value === "expense" || value === "settlement") setEntryType(value);
      }}
      className="shrink-0 flex-nowrap justify-start gap-2"
    >
      {(entryType === "settlement" ? [...ENTRY_TYPE_FILTERS].reverse() : ENTRY_TYPE_FILTERS).map(({ value, label }) => (
        <ToggleGroupItem key={value} value={value} variant="outline" className={ENTRY_TYPE_FILTER_CLASS}>
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
  const participantFilter = (
    <HistoryParticipantFilter
      key="participants"
      people={people}
      selectedPeople={selectedPeople}
      onApply={onParticipantIdsChange}
    />
  );

  return (
    <div className="space-y-6">
      {showHistorySearch ? (
        <section aria-labelledby="history-search-heading">
          <h2 id="history-search-heading" className="sr-only">
            Search history
          </h2>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search expenses, people, or currency"
              aria-label="Search history"
              className="pl-10"
            />
          </div>
        </section>
      ) : null}

      <div
        ref={filterRowRef}
        role="group"
        aria-label="History filters"
        className="-mx-1 flex flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <Button
          type="button"
          variant="outline"
          className={cn(
            "h-10 w-11 shrink-0 border-primary p-0 text-primary hover:bg-primary/10",
            !filtersActive && "bg-primary/5",
          )}
          aria-label={filtersActive ? "Clear filters" : "All history"}
          aria-pressed={filtersActive ? undefined : true}
          title={filtersActive ? "Clear filters" : undefined}
          onClick={clearFilters}
        >
          <span aria-hidden className="grid place-items-center">
            <span className={cn("col-start-1 row-start-1 motion-safe:transition-opacity", filtersActive && "opacity-0")}>
              All
            </span>
            <X className={cn("col-start-1 row-start-1 motion-safe:transition-opacity", !filtersActive && "opacity-0")} />
          </span>
        </Button>
        {selectedPeople.length > 0 ? [participantFilter, entryTypeFilters] : [entryTypeFilters, participantFilter]}
      </div>

      {visibleGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
          <p className="font-medium text-foreground">
            {noLinkedEntries ? "No linked entries" : "No matching history"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {noLinkedEntries && reviewedParticipant
              ? reviewedParticipant.archived
                ? `Restore ${reviewedParticipant.name} before deleting them.`
                : `You can now delete ${reviewedParticipant.name} from Participants.`
              : "Try changing your filters or search."}
          </p>
        </div>
      ) : null}

      {visibleGroups.map(([date, items]) => (
        <section key={date} className="space-y-3" aria-labelledby={`history-${date}`}>
          <SectionHeading
            id={`history-${date}`}
            className="sm:text-lg"
          >
            {format(new Date(`${date}T00:00:00`), "MMMM d, yyyy")}
          </SectionHeading>
          <div className="flex flex-col gap-3">
            {items.map((item, itemIndex) => {
              if (item.type === "settlement") {
                const fromPerson = people.find((person) => person.id === item.fromPerson);
                const toPerson = people.find((person) => person.id === item.toPerson);
                return (
                  <Card
                    key={item.id}
                    className={cn(
                      "motion-list-enter motion-removable overflow-hidden p-0",
                    )}
                    data-removing={removingItemId === item.id ? "true" : "false"}
                    style={{ animationDelay: `${Math.min(itemIndex, 5) * 40}ms` }}
                  >
                    <div className="space-y-2 px-4 py-4">
                      <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
                        Settlement
                      </span>
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                          <ParticipantIdentity
                            person={fromPerson}
                            fallbackName={getPersonNameById(item.fromPerson ?? "")}
                            size="sm"
                            nameClassName="text-sm"
                          />
                          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                          <ParticipantIdentity
                            person={toPerson}
                            fallbackName={getPersonNameById(item.toPerson ?? "")}
                            size="sm"
                            nameClassName="text-sm"
                          />
                        </div>
                        <span className="shrink-0 text-base font-semibold tabular-nums text-foreground">
                          {item.currency} {formatCurrencyAmount(item.amount, item.currency)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Settled on{" "}
                        <time dateTime={item.date} className="tabular-nums">
                          {format(new Date(item.date), "MMM d, yyyy · h:mm a")}
                        </time>
                      </p>
                    </div>
                    {onRemoveSettlement ? (
                      <div className="bg-muted/15 px-4 pb-3 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="w-full gap-2 font-medium"
                          aria-label={`Undo payment from ${getPersonNameById(item.fromPerson ?? "")} to ${getPersonNameById(item.toPerson ?? "")}, ${getCurrencyByValue(item.currency)?.iso ?? item.currency} ${formatCurrencyAmount(item.amount, item.currency)}`}
                          onClick={() => setSettlementToUndo(item)}
                        >
                          <Undo2 className="h-4 w-4" aria-hidden />
                          Undo settlement
                        </Button>
                      </div>
                    ) : null}
                  </Card>
                );
              }

              const paidByPerson = people.find((person) => person.id === item.paidBy);
              const displaySplits = getDisplayPersonSplits(item);

              return (
                <Card
                  key={item.id}
                  className="motion-list-enter motion-removable overflow-hidden p-0"
                  data-removing={removingItemId === item.id ? "true" : "false"}
                  style={{ animationDelay: `${Math.min(itemIndex, 5) * 40}ms` }}
                >
                  <div className="space-y-4 px-4 pb-2 pt-4">
                    <div>
                      <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                        Expense
                      </span>
                      <div className="mt-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <h3 className="min-w-0 flex-1 text-base font-semibold leading-snug tracking-tight text-foreground">
                          {item.description}
                        </h3>
                        <span className="shrink-0 text-base font-semibold tabular-nums text-foreground">
                          {item.currency} {formatCurrencyAmount(item.amount, item.currency)}
                        </span>
                      </div>
                    </div>

                    <dl className="grid gap-3 text-sm">
                      <div>
                        <dt className="sr-only">Paid by</dt>
                        <dd className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-muted-foreground">Paid by</span>
                          <ParticipantIdentity
                            person={paidByPerson}
                            fallbackName={getPersonNameById(item.paidBy ?? "")}
                            size="sm"
                            nameClassName="text-sm"
                          />
                        </dd>
                      </div>
                    </dl>

                    {displaySplits?.length ? (
                      <div className="rounded-lg border border-border/80 bg-muted/25 px-3 py-2.5">
                        <p className="mb-2 text-sm font-medium text-muted-foreground">
                          Amount per person
                        </p>
                        <ul className="space-y-2">
                          {displaySplits.map((split) => {
                            const person = people.find((candidate) => candidate.id === split.personId);
                            return (
                              <li key={split.personId} className="flex items-center justify-between gap-3 text-sm">
                                <ParticipantIdentity
                                  person={person}
                                  size="sm"
                                  nameClassName="text-sm"
                                />
                                <span className="shrink-0 font-medium tabular-nums text-foreground">
                                  {item.currency} {formatCurrencyAmount(split.amount, item.currency)}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : null}
                  </div>

                  {onEditItem || onRemoveItem ? (
                    <div className="flex gap-3 bg-muted/15 px-4 pb-3 pt-2">
                      {onEditItem && item.billItem ? (
                        <Button
                          type="button"
                          variant="outline"
                          className="flex-1 gap-2 font-medium"
                          aria-label={`Edit ${item.description}`}
                          onClick={() => onEditItem(item.billItem!)}
                        >
                          <IconEdit className="h-4 w-4" />
                          Edit
                        </Button>
                      ) : null}
                      {onRemoveItem ? (
                        <Button
                          type="button"
                          variant="deleteOutline"
                          className="flex-1 gap-2 font-medium"
                          aria-label={`Delete ${item.description}`}
                          onClick={() => setExpenseToDelete(item)}
                        >
                          <IconBin className="h-4 w-4" />
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </section>
      ))}

      {groupedItems.length > visibleDateGroups ? (
        <Button
          type="button"
          variant="secondary"
          className="h-12 w-full"
          onClick={() =>
            setVisibleDateGroups((current) => current + INITIAL_VISIBLE_DATE_GROUPS)
          }
        >
          Load older entries
        </Button>
      ) : null}

      <ConfirmBottomSheet
        open={expenseToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setExpenseToDelete(null);
        }}
        visual="delete"
        title="Delete this expense?"
        description="This removes it from the trip. You can’t undo this."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!expenseToDelete || !onRemoveItem) return;
          const label = expenseToDelete.description.trim() || "Expense";
          setRemovingItemId(expenseToDelete.id);
          try {
            await waitForMotion(200);
            await onRemoveItem(expenseToDelete.id);
            toast.success("Expense deleted", {
              description: `“${label}” was removed from this trip.`,
            });
          } finally {
            setRemovingItemId(null);
          }
        }}
      />

      <ConfirmBottomSheet
        open={settlementToUndo !== null}
        onOpenChange={(open) => {
          if (!open) setSettlementToUndo(null);
        }}
        title="Undo this settlement?"
        description="This moves the balance back to Pending so it can be settled again."
        confirmLabel="Undo settlement"
        confirmVariant="default"
        onConfirm={async () => {
          if (!settlementToUndo || !onRemoveSettlement) return;
          setRemovingItemId(settlementToUndo.id);
          try {
            await waitForMotion(200);
            await onRemoveSettlement(settlementToUndo.id);
            toast.success("Settlement undone");
          } finally {
            setRemovingItemId(null);
          }
        }}
      />
    </div>
  );
}
