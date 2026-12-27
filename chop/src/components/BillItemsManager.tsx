import { useState, useLayoutEffect, useMemo, useRef } from "react";
import { IconPlus } from "@/components/icons/app-icons";
import { Input } from "@/components/ui/input";
import { InfoCallout } from "@/components/ui/info-callout";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BillItem, Person, SplitMode, PersonSplit } from "@/types";
import { getCurrencyByValue } from "@/lib/currencies";
import {
  amountInMinorUnits,
  formatCurrencyAmount,
  getCurrencyFractionDigits,
} from "@/lib/format-amount";
import {
  amountsEqually,
  amountsFromPercents,
  equalSplitPercents,
} from "@/lib/split-total-by-percents";
import { CurrencyBottomSheet, PersonBottomSheet } from "@/components/form-bottom-sheets";
import { toast } from "@/lib/app-toast";
import {
  readLastSplitMode,
  rememberLastSplitMode,
} from "@/lib/bill-form-preferences";
import { readBillDraft, storeBillDraft, type BillDraft } from "@/lib/bill-draft";
import { getLocalDateKey } from "@/lib/local-date-key";
import { cn } from "@/lib/utils";
import PersonAvatar from "./PersonAvatar";
import { FeedbackIcon } from "@/components/FeedbackIcon";
import { useTransientFeedback } from "@/hooks/use-transient-feedback";
import {
  FloatingActionButton,
  TripFloatingActionBar,
} from "@/components/trip-floating-action-bar";

interface BillItemsManagerProps {
  billItems: BillItem[];
  people: Person[];
  tripId: string;
  activeCurrency: string;
  onAddItem: (item: BillItem) => Promise<void>;
  editingItem?: BillItem | null;
  onUpdateItem?: (item: BillItem) => Promise<void>;
  onCancelEdit?: () => void;
}

const BOTTOM_NAV_HEIGHT_PX = 56;
const BILL_ACTION_NAV_GAP_PX = 16;
const INLINE_ACTION_VISIBLE_RATIO = 0.75;

function useInlineBillActionsVisibility(
  actionRef: React.RefObject<HTMLDivElement>,
) {
  const [isInlineVisible, setIsInlineVisible] = useState(false);

  useLayoutEffect(() => {
    const action = actionRef.current;
    if (!action) return;

    let observer: IntersectionObserver | null = null;

    const getBottomObstruction = () => {
      const safeAreaBottom = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--safe-area-bottom",
        ),
      );

      return (
        BOTTOM_NAV_HEIGHT_PX +
        BILL_ACTION_NAV_GAP_PX +
        (Number.isFinite(safeAreaBottom) ? safeAreaBottom : 0)
      );
    };

    const updateVisibility = () => {
      const rect = action.getBoundingClientRect();
      const viewport = window.visualViewport;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom =
        viewportTop + (viewport?.height ?? window.innerHeight) - getBottomObstruction();
      const visibleHeight = Math.max(
        0,
        Math.min(rect.bottom, viewportBottom) - Math.max(rect.top, viewportTop),
      );

      setIsInlineVisible(
        rect.height > 0 && visibleHeight / rect.height >= INLINE_ACTION_VISIBLE_RATIO,
      );
    };

    const observe = () => {
      observer?.disconnect();
      updateVisibility();

      if (!("IntersectionObserver" in window)) return;

      observer = new IntersectionObserver(updateVisibility, {
        rootMargin: `0px 0px -${getBottomObstruction()}px 0px`,
        threshold: [0, INLINE_ACTION_VISIBLE_RATIO, 1],
      });
      observer.observe(action);
    };

    observe();
    window.addEventListener("resize", observe);
    window.visualViewport?.addEventListener("resize", observe);
    window.visualViewport?.addEventListener("scroll", updateVisibility);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", observe);
      window.visualViewport?.removeEventListener("resize", observe);
      window.visualViewport?.removeEventListener("scroll", updateVisibility);
    };
  }, [actionRef]);

  return isInlineVisible;
}

export default function BillItemsManager({
  billItems,
  people,
  tripId,
  activeCurrency,
  onAddItem,
  editingItem = null,
  onUpdateItem,
  onCancelEdit,
}: BillItemsManagerProps) {
  const billId = editingItem?.id;
  const defaults = (item = editingItem, recent = billItems.at(-1)): BillDraft => {
    const source = item ?? recent;
    const selectable = new Set(people.filter((person) =>
      !person.archived || (item && (person.id === item.paidBy || item.sharedWith.includes(person.id)))
    ).map((person) => person.id));
    return {
      description: item?.description ?? "",
      amount: item ? String(item.amount) : "",
      currency: source?.currency ?? activeCurrency,
      paidBy: source?.paidBy && selectable.has(source.paidBy) ? source.paidBy : null,
      sharedWith: source?.sharedWith.filter((id) => selectable.has(id)) ?? [],
      date: getLocalDateKey(item?.date ?? new Date().toISOString()),
      splitMode: item
        ? item.splitMode ?? (item.personSplits?.length ? "amount" : "equal")
        : readLastSplitMode(tripId),
      amounts: Object.fromEntries(item?.personSplits?.map((split) => [split.personId, String(split.amount)]) ?? []),
      percents: item?.splitPercents ?? {},
      manualPercents: Boolean(item?.splitPercents),
    };
  };

  const [savedDraft] = useState(() => readBillDraft(tripId, billId));
  const [draft, setDraft] = useState(() => savedDraft ?? defaults());
  const [dirty, setDirty] = useState(Boolean(savedDraft));
  const [submitting, setSubmitting] = useState(false);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const submittingRef = useRef(false);
  const saveFeedback = useTransientFeedback(1200);
  const inlineActionsRef = useRef<HTMLDivElement>(null);
  const inlineActionsVisible = useInlineBillActionsVisibility(inlineActionsRef);

  const selectablePeople = people.filter((person) =>
    !person.archived || (editingItem && (person.id === editingItem.paidBy || editingItem.sharedWith.includes(person.id)))
  );
  const sharedWith = draft.sharedWith.filter((id) => selectablePeople.some((person) => person.id === id));
  const paidBy = selectablePeople.find((person) => person.id === draft.paidBy);
  const splitMode = draft.splitMode;
  const usedCurrencyValues = useMemo(() => [...new Set(billItems.map((item) => item.currency))], [billItems]);
  const currency = getCurrencyByValue(draft.currency)?.iso ?? draft.currency;
  const fractionDigits = getCurrencyFractionDigits(draft.currency);
  const scale = 10 ** fractionDigits;
  const totalUnits = amountInMinorUnits(draft.amount, fractionDigits);
  const percentDefaults = equalSplitPercents(sharedWith.length);
  const percents = draft.manualPercents
    ? draft.percents
    : Object.fromEntries(sharedWith.map((id, i) => [id, percentDefaults[i]!.toFixed(2)]));
  const shareInputs = splitMode === "amount" ? draft.amounts : percents;
  const shareDigits = splitMode === "amount" ? fractionDigits : 2;
  const shares = sharedWith.map((id) => ({
    personId: id,
    units: amountInMinorUnits(shareInputs[id] || "0", shareDigits),
  }));
  const invalidShares = shares.some(({ units }) => units == null);
  const assigned = shares.reduce((sum, { units }) => sum + (units ?? 0), 0);
  const target = splitMode === "amount" ? totalUnits : 10_000;
  const remaining = target == null ? null : target - assigned;
  const validSplit = splitMode === "equal" || (!invalidShares && remaining === 0);
  const amountIsInvalid = Boolean(draft.amount) && !(totalUnits && totalUnits > 0);
  const amountError = fractionDigits === 0
    ? `Enter a whole amount in ${currency}.`
    : `Enter a positive amount in ${currency} with up to ${fractionDigits} decimal places. Use a period if a comma is ambiguous.`;
  const renderUnits = (units: number) =>
    splitMode === "percentage"
      ? `${(units / 100).toFixed(2)}%`
      : `${currency} ${formatCurrencyAmount(units / scale, draft.currency)}`;
  const splitStatus = invalidShares
    ? splitMode === "percentage" ? "Enter valid percentages with up to two decimal places." : amountError
    : remaining == null ? "Enter the bill amount to check the split."
      : remaining === 0 ? `${renderUnits(assigned)} assigned`
        : `${renderUnits(Math.abs(remaining))} ${remaining > 0 ? "left to assign" : "over"}`;

  const updateDraft = (changes: Partial<BillDraft>) => {
    const next = { ...draft, ...changes };
    setDraft(next);
    setDirty(true);
    storeBillDraft(tripId, billId, next);
  };

  const discardDraft = () => {
    storeBillDraft(tripId, billId, null);
    setDraft(defaults());
    setAttemptedSave(false);
    setDirty(false);
    onCancelEdit?.();
  };

  const handleSaveItem = async () => {
    if (submittingRef.current) return;
    setAttemptedSave(true);
    if (!draft.description.trim() || !totalUnits || !paidBy || !sharedWith.length || !validSplit || !draft.date) return;

    const amount = totalUnits / scale;
    let personSplits: PersonSplit[];
    if (splitMode === "equal") {
      personSplits = amountsEqually(amount, sharedWith, fractionDigits);
    } else if (splitMode === "percentage") {
      personSplits = amountsFromPercents(
        amount,
        shares.map(({ personId, units }) => ({ personId, percent: (units ?? 0) / 100 })),
        fractionDigits,
      );
    } else {
      personSplits = shares.map(({ personId, units }) => ({ personId, amount: (units ?? 0) / scale }));
    }

    const requestId = billId ?? draft.requestId ?? crypto.randomUUID();
    const submittedDraft = billId ? draft : { ...draft, requestId };
    const item: BillItem = {
      id: requestId,
      description: draft.description.trim(),
      amount,
      paidBy: paidBy.id,
      sharedWith,
      currency: draft.currency,
      date: draft.date,
      personSplits,
      splitMode,
      splitPercents: splitMode === "percentage"
        ? Object.fromEntries(shares.map(({ personId, units }) => [personId, ((units ?? 0) / 100).toFixed(2)]))
        : undefined,
    };

    submittingRef.current = true;
    setSubmitting(true);
    setDraft(submittedDraft);
    storeBillDraft(tripId, billId, submittedDraft);
    try {
      if (editingItem && onUpdateItem) await onUpdateItem(item);
      else await onAddItem(item);
      if (JSON.stringify(readBillDraft(tripId, billId)) === JSON.stringify(submittedDraft)) {
        storeBillDraft(tripId, billId, null);
      }
      setDraft(defaults(null, item));
      setDirty(false);
      setAttemptedSave(false);
      if (!editingItem) {
        saveFeedback.trigger();
        toast.success("Item added to the bill!", { id: "bill-save" });
      }
    } catch {
      // The parent reports the save error and the current draft remains available.
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const setSharedWith = (next: string[]) => updateDraft({ sharedWith: next });
  const togglePersonInSharedWith = (personId: string) =>
    setSharedWith(sharedWith.includes(personId) ? sharedWith.filter((id) => id !== personId) : [...sharedWith, personId]);
  const selectAllChecked = selectablePeople.length > 0 && sharedWith.length === selectablePeople.length;
  const handlePersonAmountChange = (personId: string, value: string) =>
    updateDraft({ amounts: { ...draft.amounts, [personId]: value } });
  const handlePersonPercentChange = (personId: string, value: string) =>
    updateDraft({ manualPercents: true, percents: { ...percents, [personId]: value } });

  const renderBillActions = (
    presentation: "inline" | "floating",
    interactive: boolean,
  ) => {
    const ActionButton = presentation === "floating" ? FloatingActionButton : Button;
    const inlineButtonClassName =
      presentation === "inline" ? "h-12 min-h-12 text-base font-medium" : undefined;
    const inactiveClassName = interactive ? undefined : "pointer-events-none";

    if (editingItem && onCancelEdit) {
      return (
        <div
          className={cn(
            "flex w-full gap-2",
            presentation === "floating" && "max-w-sm",
          )}
        >
          <ActionButton
            type="button"
            variant="outline"
            className={cn("flex-1", inlineButtonClassName, inactiveClassName)}
            onClick={discardDraft}
            disabled={submitting}
            tabIndex={interactive ? 0 : -1}
          >
            {dirty ? "Discard changes" : "Cancel"}
          </ActionButton>
          <ActionButton
            type="button"
            onClick={() => void handleSaveItem()}
            disabled={selectablePeople.length === 0 || submitting}
            className={cn("flex-1", inlineButtonClassName, inactiveClassName)}
            tabIndex={interactive ? 0 : -1}
          >
            {submitting ? "Saving…" : "Save changes"}
          </ActionButton>
        </div>
      );
    }

    return (
      <ActionButton
        type="button"
        onClick={() => void handleSaveItem()}
        disabled={selectablePeople.length === 0 || submitting || saveFeedback.active}
        className={cn(
          presentation === "inline" && "w-full",
          inlineButtonClassName,
          inactiveClassName,
        )}
        tabIndex={interactive ? 0 : -1}
      >
        <FeedbackIcon active={saveFeedback.active}>
          <IconPlus className="h-5 w-5" />
        </FeedbackIcon>
        {submitting
          ? "Adding…"
          : saveFeedback.active
            ? "Added"
            : editingItem
              ? "Save changes"
              : "Add bill"}
      </ActionButton>
    );
  };

  return (
    <fieldset disabled={submitting} className="min-w-0 space-y-4">
          <div
            key={saveFeedback.sequence}
            className={cn(
              "grid grid-cols-1 gap-4",
              saveFeedback.sequence > 0 && "bill-form-reset",
            )}
          >
            {/* Description row - full width */}
            <div className="space-y-2.5">
              <Label htmlFor="description">Description</Label>
              <Input
                id="description"
                value={draft.description}
                onChange={(event) => updateDraft({ description: event.target.value })}
                aria-invalid={attemptedSave && !draft.description.trim()}
                placeholder="e.g., Pizza"
              />
            </div>

            <div className="space-y-2.5">
              <Label htmlFor="amount">Amount</Label>
              <div className="grid grid-cols-[minmax(0,1fr)_7.25rem] gap-2.5">
                <Input
                  id="amount"
                  type="text"
                  inputMode="decimal"
                  value={draft.amount}
                  onChange={(event) => updateDraft({ amount: event.target.value })}
                  aria-invalid={amountIsInvalid || (attemptedSave && !totalUnits)}
                  aria-describedby={amountIsInvalid ? "bill-amount-error" : undefined}
                  placeholder={fractionDigits === 0 ? "0" : "0.00"}
                />
                <CurrencyBottomSheet
                  id="currency"
                  value={draft.currency}
                  onValueChange={(currency) => updateDraft({ currency })}
                  label="Currency"
                  usedCurrencyValues={usedCurrencyValues}
                  compact
                />
              </div>
              {amountIsInvalid && <p id="bill-amount-error" className="text-sm text-destructive-action">{amountError}</p>}
            </div>

            <PersonBottomSheet
              id="paidBy"
              value={paidBy?.id ?? ""}
              onValueChange={(paidBy) => updateDraft({ paidBy })}
              people={selectablePeople}
              label="Paid by"
              placeholder="Select who paid"
            />

            <div className="min-w-0 space-y-2.5">
              <Label htmlFor="expense-date">Date</Label>
              <div className="h-12 overflow-hidden rounded-md border border-input bg-background px-3.5 ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 has-[:disabled]:opacity-50">
                <Input
                  id="expense-date"
                  type="date"
                  className="expense-date-input inline-flex h-full min-h-0 min-w-0 max-w-full appearance-none items-center border-0 bg-transparent p-0 focus-visible:ring-0 focus-visible:ring-offset-0 dark:[color-scheme:dark]"
                  value={draft.date}
                  onChange={(event) => updateDraft({ date: event.target.value })}
                />
              </div>
            </div>
          </div>

          {/* Split Mode Selection */}
          <div className="space-y-2.5">
            <Label>Split mode</Label>
            <ToggleGroup
              type="single"
              value={splitMode}
              onValueChange={(value) => {
                if (!value) return;
                const nextMode = value as SplitMode;
                updateDraft({ splitMode: nextMode });
                rememberLastSplitMode(tripId, nextMode);
              }}
              className="flex flex-wrap justify-start gap-2"
            >
              <ToggleGroupItem
                value="equal"
                className="text-sm rounded-full border border-input bg-card px-4 py-1.5 text-muted-foreground hover:bg-accent data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                Equally
              </ToggleGroupItem>
              <ToggleGroupItem
                value="amount"
                className="text-sm rounded-full border border-input bg-card px-4 py-1.5 text-muted-foreground hover:bg-accent data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                By amount
              </ToggleGroupItem>
              <ToggleGroupItem
                value="percentage"
                className="text-sm rounded-full border border-input bg-card px-4 py-1.5 text-muted-foreground hover:bg-accent data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                By %
              </ToggleGroupItem>
            </ToggleGroup>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label>Shared with</Label>
              {splitMode === "percentage" && draft.manualPercents && (
                <Button type="button" variant="outline" size="sm" onClick={() => updateDraft({ manualPercents: false, percents: {} })}>
                  Split equally
                </Button>
              )}
            </div>
            <div role="group" aria-label="People sharing this bill" aria-describedby={splitMode !== "equal" ? "split-status" : undefined} className="grid grid-cols-1 gap-3">
              {selectablePeople.length > 0 && (
                <div
                  className={cn(
                    "flex items-center gap-4 rounded-lg border bg-card px-3 py-3.5 transition-colors",
                    selectAllChecked
                      ? "border-primary bg-primary/5"
                      : "border-border"
                  )}
                >
                  <Checkbox
                    id="select-all-shared"
                    checked={selectAllChecked}
                    onCheckedChange={(c) => {
                      if (c === true) {
                        setSharedWith(selectablePeople.map((person) => person.id));
                      } else {
                        setSharedWith([]);
                      }
                    }}
                    className="text-primary"
                  />
                  <label
                    htmlFor="select-all-shared"
                    className="flex min-w-0 flex-1 cursor-pointer items-center text-base font-medium text-foreground"
                  >
                    Select all
                  </label>
                  {splitMode !== "equal" && (
                    <div
                      className="shrink-0 sm:w-48"
                      aria-hidden
                    />
                  )}
                </div>
              )}
              {selectablePeople.map((person) => {
                const included = sharedWith.includes(person.id);
                return (
                <div
                  key={person.id}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border bg-card px-3 py-3.5 transition-colors",
                    included
                      ? "border-primary bg-primary/5"
                      : "border-border"
                  )}
                >
                  <Checkbox
                    id={`person-${person.id}`}
                    checked={included}
                    onCheckedChange={() => togglePersonInSharedWith(person.id)}
                    className="text-primary"
                  />
                  <label
                    htmlFor={`person-${person.id}`}
                    className="flex min-w-0 flex-1 cursor-pointer items-center text-base text-foreground"
                  >
                    <PersonAvatar
                      name={person.name}
                      seed={person.avatarSeed}
                      size="sm"
                    />
                    <span className="ml-2 font-medium">{person.name}</span>
                  </label>
                  {splitMode === "amount" && included && (
                    <div
                      className="flex shrink-0 items-center gap-1.5 pl-1"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={draft.amounts[person.id] || ""}
                        onChange={(e) =>
                          handlePersonAmountChange(person.id, e.target.value)
                        }
                        placeholder="0.00"
                        className="h-10 min-h-10 w-36 text-left text-sm tabular-nums"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`${person.name} share amount`}
                      />
                      <span
                        className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground"
                        aria-hidden
                      >
                        {getCurrencyByValue(draft.currency)?.symbol ?? draft.currency}
                      </span>
                    </div>
                  )}
                  {splitMode === "percentage" && included && (
                    <div
                      className="flex shrink-0 items-center gap-1.5 pl-1"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={percents[person.id] || ""}
                        onChange={(e) =>
                          handlePersonPercentChange(person.id, e.target.value)
                        }
                        placeholder="0"
                        className="h-10 min-h-10 w-24 text-left text-sm tabular-nums"
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`${person.name} share percent`}
                      />
                      <span
                        className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground"
                        aria-hidden
                      >
                        %
                      </span>
                    </div>
                  )}
                </div>
                );
              })}
              {people.length === 0 && (
                <span className="col-span-full text-base text-muted-foreground">
                  Add people first
                </span>
              )}
            </div>
          </div>

          {splitMode !== "equal" && (
            <p id="split-status" role="status" className={cn("text-sm font-medium", validSplit ? "text-muted-foreground" : "text-destructive-action")}>
              {splitStatus}
            </p>
          )}
          <InfoCallout>
            {paidBy ? `${paidBy.name} paid` : "Choose who paid"} · {sharedWith.length}{" "}
            {sharedWith.length === 1 ? "person" : "people"} splitting
          </InfoCallout>
          {dirty && !editingItem && (
            <Button
              type="button"
              variant="secondary"
              className="h-12 w-full text-base"
              disabled={submitting}
              onClick={discardDraft}
            >
              Discard draft
            </Button>
          )}
          {attemptedSave && (!draft.description.trim() || !totalUnits || !paidBy || !sharedWith.length || !validSplit || !draft.date) && (
            <p role="alert" className="text-sm text-destructive-action">
              {!draft.description.trim() ? "Enter a description."
                : !totalUnits ? amountError
                : !paidBy ? "Choose who paid."
                : !draft.date ? "Choose an expense date."
                : !sharedWith.length ? "Select at least one person to split with."
                : splitStatus}
            </p>
          )}

          <div
            ref={inlineActionsRef}
            className="!mt-6 min-h-12"
            data-bill-actions="inline"
          >
            <div
              className={cn(
                "transition-[opacity,transform] duration-300 motion-reduce:transition-none",
                inlineActionsVisible
                  ? "translate-y-0 scale-100 opacity-100"
                  : "translate-y-1 scale-[0.99] opacity-0",
              )}
              aria-hidden={!inlineActionsVisible}
              style={{ transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" }}
            >
              {renderBillActions("inline", inlineActionsVisible)}
            </div>
          </div>

          <TripFloatingActionBar>
            <div
              className={cn(
                "flex w-full justify-center transition-[opacity,transform] duration-300 motion-reduce:transition-none",
                inlineActionsVisible
                  ? "translate-y-1 scale-[0.99] opacity-0"
                  : "translate-y-0 scale-100 opacity-100",
              )}
              data-bill-actions="floating"
              aria-hidden={inlineActionsVisible}
              style={{
                pointerEvents: inlineActionsVisible ? "none" : "auto",
                transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              {renderBillActions("floating", !inlineActionsVisible)}
            </div>
          </TripFloatingActionBar>
        </fieldset>
  );
}
