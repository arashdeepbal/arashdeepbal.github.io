import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsUpDown, Search } from "lucide-react";
import { SelectionBottomSheet } from "@/components/bottom-sheet-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  BILL_CURRENCIES,
  currencyMatchesQuery,
  getCurrencyByValue,
  type BillCurrency,
} from "@/lib/currencies";
import type { Person } from "@/types";
import { ParticipantIdentity } from "@/components/ParticipantIdentity";

interface CurrencyBottomSheetProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  hideLabel?: boolean;
  compact?: boolean;
  /** Stored `value` fields from bill line items, first-seen order (may include unknown codes). */
  usedCurrencyValues?: string[];
  /** Limits selection to these stored currency values when a screen has a fixed set. */
  availableCurrencyValues?: string[];
  /** Optional non-currency choice shown above the trip currencies. */
  emptyOption?: {
    value: string;
    label: string;
    description?: string;
    emoji?: string;
  };
}

function CurrencyRow({
  c,
  selected,
  onSelect,
}: {
  c: BillCurrency;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        "motion-press flex w-full items-center gap-4 border-b border-border py-4 pl-4 pr-4 text-left transition-colors",
        "hover:bg-muted/50",
        selected && "bg-primary/5"
      )}
      onClick={onSelect}
    >
      <span className="shrink-0 text-2xl leading-none" aria-hidden>
        {c.flag}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-foreground">{c.iso}</p>
        <p className="text-sm text-muted-foreground">{c.fullName}</p>
      </div>
      <span className="shrink-0 text-sm font-medium text-muted-foreground">{c.symbol}</span>
    </button>
  );
}

export function CurrencyBottomSheet({
  id,
  value,
  onValueChange,
  label,
  hideLabel = false,
  compact = false,
  usedCurrencyValues = [],
  availableCurrencyValues,
  emptyOption,
}: CurrencyBottomSheetProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchResultsRef = useRef<HTMLDivElement>(null);
  const current = getCurrencyByValue(value);
  const showLabel = !hideLabel && !compact;
  const fallbackLabel = emptyOption?.value === value ? emptyOption.label : value || "Select currency";

  const usedInTrip = useMemo((): BillCurrency[] => {
    const list: BillCurrency[] = [];
    const seen = new Set<string>();
    for (const v of usedCurrencyValues) {
      const c = getCurrencyByValue(v);
      if (c && !seen.has(c.value)) {
        seen.add(c.value);
        list.push(c);
      }
    }
    return list;
  }, [usedCurrencyValues]);

  const selectableCurrencies = useMemo(
    () =>
      availableCurrencyValues
        ? availableCurrencyValues
            .map((value) => getCurrencyByValue(value))
            .filter((currency): currency is BillCurrency => Boolean(currency))
        : BILL_CURRENCIES,
    [availableCurrencyValues],
  );

  const allExceptUsed = useMemo(() => {
    const used = new Set(usedInTrip.map((c) => c.value));
    return selectableCurrencies.filter((c) => !used.has(c.value));
  }, [selectableCurrencies, usedInTrip]);

  const { usedFiltered, otherFiltered } = useMemo(() => {
    const u = usedInTrip.filter((c) => currencyMatchesQuery(c, search));
    const o = allExceptUsed.filter((c) => currencyMatchesQuery(c, search));
    return { usedFiltered: u, otherFiltered: o };
  }, [usedInTrip, allExceptUsed, search]);

  const hasSearch = search.trim().length > 0;
  const noResults = hasSearch && usedFiltered.length === 0 && otherFiltered.length === 0;

  useEffect(() => {
    if (open) {
      setSearch("");
      const t = requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
      return () => cancelAnimationFrame(t);
    }
  }, [open]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setSearch("");
    }
  };

  return (
    <div className={showLabel ? "space-y-2" : undefined}>
      {showLabel && <Label htmlFor={id}>{label}</Label>}
      <Button
        id={id}
        type="button"
        variant="outline"
        className={cn(
          "h-auto min-h-12 w-full justify-between gap-2 px-3 py-2.5 text-left font-normal",
          compact && "h-12 py-0",
        )}
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={compact ? `${label}, ${current?.fullName ?? fallbackLabel}` : hideLabel ? label : undefined}
      >
        <span className={cn("flex min-w-0 flex-1 items-center gap-3", compact && "gap-2")}>
          {current ? (
            <>
              <span className={cn("shrink-0 text-2xl leading-none", compact && "text-xl")} aria-hidden>
                {current.flag}
              </span>
              <span className="min-w-0 flex-1 text-left">
                <span className={cn("block text-base font-semibold text-foreground", compact && "text-sm")}>
                  {current.iso}
                </span>
                {!compact && (
                  <span className="line-clamp-1 text-sm text-muted-foreground">{current.fullName}</span>
                )}
              </span>
            </>
          ) : (
            <>
              {emptyOption?.value === value && emptyOption.emoji ? (
                <span className="shrink-0 text-2xl leading-none" aria-hidden>
                  {emptyOption.emoji}
                </span>
              ) : null}
              <span className={cn("text-muted-foreground", compact && "truncate text-sm")}>
                {fallbackLabel}
              </span>
            </>
          )}
        </span>
        <ChevronsUpDown className={cn("size-4 shrink-0 opacity-50", compact && "size-3.5")} aria-hidden />
      </Button>

      <SelectionBottomSheet
        open={open}
        onOpenChange={handleOpenChange}
        title="Select currency"
        description="Search for and choose a currency for this bill."
        fitVisualViewport
        scrollRegionRef={searchResultsRef}
        headerContent={
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              ref={searchInputRef}
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                searchResultsRef.current?.scrollTo({ top: 0 });
              }}
              placeholder="Search by name or code"
              className="h-10 pl-9"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
            />
          </div>
        }
      >
            {emptyOption ? (
              <button
                type="button"
                className={cn(
                  "motion-press flex w-full items-center justify-between gap-4 border-b border-border px-4 py-4 text-left transition-colors hover:bg-muted/50",
                  value === emptyOption.value && "bg-primary/5",
                )}
                onClick={() => {
                  onValueChange(emptyOption.value);
                  handleOpenChange(false);
                }}
              >
                {emptyOption.emoji ? (
                  <span className="shrink-0 text-2xl leading-none" aria-hidden>
                    {emptyOption.emoji}
                  </span>
                ) : null}
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold text-foreground">{emptyOption.label}</span>
                  {emptyOption.description ? (
                    <span className="mt-0.5 block text-sm text-muted-foreground">{emptyOption.description}</span>
                  ) : null}
                </span>
                {value === emptyOption.value ? (
                  <span className="text-sm font-medium text-primary">Selected</span>
                ) : null}
              </button>
            ) : null}
            {noResults && (
              <p className="px-4 py-8 text-center text-sm text-muted-foreground">No matching currencies</p>
            )}

            {!noResults && !hasSearch && usedFiltered.length > 0 && (
              <div>
                <p className="bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  In this trip
                </p>
                {usedFiltered.map((c) => (
                  <CurrencyRow
                    key={`trip-${c.value}`}
                    c={c}
                    selected={value === c.value}
                    onSelect={() => {
                      onValueChange(c.value);
                      handleOpenChange(false);
                    }}
                  />
                ))}
              </div>
            )}

            {!noResults && !hasSearch && otherFiltered.length > 0 && (
              <div>
                {usedInTrip.length > 0 && (
                  <p className="bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    All currencies
                  </p>
                )}
                {otherFiltered.map((c) => (
                  <CurrencyRow
                    key={c.value}
                    c={c}
                    selected={value === c.value}
                    onSelect={() => {
                      onValueChange(c.value);
                      handleOpenChange(false);
                    }}
                  />
                ))}
              </div>
            )}

            {hasSearch && !noResults && (
              <div>
                {usedFiltered.length > 0 && (
                  <div>
                    <p className="bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      In this trip
                    </p>
                    {usedFiltered.map((c) => (
                      <CurrencyRow
                        key={`s-trip-${c.value}`}
                        c={c}
                        selected={value === c.value}
                        onSelect={() => {
                          onValueChange(c.value);
                          handleOpenChange(false);
                        }}
                      />
                    ))}
                  </div>
                )}
                {otherFiltered.length > 0 && (
                  <div>
                    {usedFiltered.length > 0 && otherFiltered.length > 0 && (
                      <p className="bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Other
                      </p>
                    )}
                    {usedFiltered.length === 0 && otherFiltered.length > 0 && (
                      <p className="bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        All currencies
                      </p>
                    )}
                    {otherFiltered.map((c) => (
                      <CurrencyRow
                        key={`s-${c.value}`}
                        c={c}
                        selected={value === c.value}
                        onSelect={() => {
                          onValueChange(c.value);
                          handleOpenChange(false);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
      </SelectionBottomSheet>
    </div>
  );
}

interface PersonBottomSheetProps {
  id?: string;
  value: string | null;
  onValueChange: (id: string) => void;
  people: Person[];
  label: string;
  placeholder: string;
  title?: string;
}

export function PersonBottomSheet({
  id,
  value,
  onValueChange,
  people,
  label,
  placeholder,
  title = "Select who paid",
}: PersonBottomSheetProps) {
  const [open, setOpen] = useState(false);
  const selected = people.find((p) => p.id === value);

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Button
        id={id}
        type="button"
        variant="outline"
        className="h-auto min-h-12 w-full justify-between gap-2 px-3 py-2.5 text-left font-normal"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          {selected ? (
            <>
              <ParticipantIdentity
                person={selected}
                size="sm"
                nameClassName="text-base"
              />
            </>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" aria-hidden />
      </Button>

      <SelectionBottomSheet
        open={open}
        onOpenChange={setOpen}
        title={title}
        description="Choose the participant who paid for this bill."
        maxHeightClassName="max-h-[min(94dvh,760px)]"
      >
            {people.map((person) => {
              const isSelected = value === person.id;
              return (
                <button
                  key={person.id}
                  type="button"
                  className={cn(
                    "motion-press flex w-full items-center gap-4 border-b border-border py-4 pl-4 pr-4 text-left transition-colors last:border-0",
                    "hover:bg-muted/50",
                    isSelected && "bg-primary/5"
                  )}
                  onClick={() => {
                    onValueChange(person.id);
                    setOpen(false);
                  }}
                >
                  <ParticipantIdentity
                    person={person}
                    size="md"
                    className="flex-1 gap-4"
                    nameClassName="text-base"
                  />
                </button>
              );
            })}
      </SelectionBottomSheet>
    </div>
  );
}
