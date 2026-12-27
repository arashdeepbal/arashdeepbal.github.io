import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InfoCallout } from "@/components/ui/info-callout";
import { IllustratedState } from "@/components/IllustratedState";
import { CurrencyBottomSheet } from "@/components/form-bottom-sheets";
import {
  FormSubpageBottomBar,
  FormSubpageHeader,
} from "@/components/form-subpage-layout";
import { Label } from "@/components/ui/label";
import { calculateDebtGroups } from "@/lib/calculate-debt-groups";
import { formatCurrencyAmount } from "@/lib/format-amount";
import { isConflict } from "@/services/database";
import { getCurrencyByValue } from "@/lib/currencies";
import {
  getDefaultConversionRate,
  parseCurrencyConversion,
  getTripCurrencies,
  isCurrencyConversionComplete,
  type CurrencyConversionRate,
} from "@/lib/currency-conversion";
import { useTripWorkspace } from "@/hooks/use-trip-workspace";
import { toast } from "@/lib/app-toast";

const KEEP_CURRENCIES_SEPARATE = "__keep_currencies_separate__";
type DebtGroups = ReturnType<typeof calculateDebtGroups>;

function currencyLabel(currency: string) {
  const definition = getCurrencyByValue(currency);
  return definition
    ? `${definition.flag} ${definition.iso} (${definition.symbol})`
    : currency;
}

function currencyCode(value: string) {
  return getCurrencyByValue(value)?.iso ?? value;
}

function SettlementByCurrency({ currencies, groups }: { currencies: string[]; groups: DebtGroups }) {
  const totals = new Map<string, { amount: number; count: number }>();
  for (const { amounts } of groups) {
    for (const { currency, amount } of amounts) {
      const previous = totals.get(currency);
      totals.set(currency, { amount: (previous?.amount ?? 0) + amount, count: (previous?.count ?? 0) + 1 });
    }
  }
  const currenciesByPaymentStatus = [...currencies].sort(
    (a, b) => Number(totals.has(b)) - Number(totals.has(a)),
  );

  return (
    <section aria-labelledby="settlements-by-currency" className="space-y-3">
      <div className="space-y-1">
        <h2 id="settlements-by-currency" className="text-base font-semibold">Settlements by currency</h2>
        <p className="text-sm text-muted-foreground">{currencies.length} currencies in this trip</p>
      </div>
      {totals.size === 0 ? (
        <IllustratedState
          className="gap-2 rounded-xl border border-border bg-muted/30 px-4 py-5"
          illustration={
            <img
              src={`${import.meta.env.BASE_URL}illustrations/summary-settled.webp`}
              alt=""
              width={112}
              height={112}
              className="size-28 object-contain"
              decoding="async"
            />
          }
          title="All settled"
          titleAs="p"
          titleClassName="text-base"
          description="No payments are due in any currency."
          descriptionClassName="text-sm"
        />
      ) : (
        <Card asChild variant="subtle" className="m-0 list-none divide-y divide-border rounded-xl p-0">
          <ul role="list">
            {currenciesByPaymentStatus.map((currency) => {
              const details = getCurrencyByValue(currency);
              const pending = totals.get(currency);
              return (
                <li key={currency} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    {details?.flag && <span className="shrink-0 text-2xl leading-none" aria-hidden>{details.flag}</span>}
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{details?.fullName ?? currency}</p>
                      {details && <p className="text-sm text-muted-foreground">{details.iso}</p>}
                    </div>
                  </div>
                  <div className="min-w-20 text-right">
                    {pending ? (
                      <>
                        <p className="font-semibold tabular-nums">
                          {details?.symbol ?? currencyCode(currency)} {formatCurrencyAmount(pending.amount, currency)}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {pending.count} {pending.count === 1 ? "payment" : "payments"} due
                        </p>
                      </>
                    ) : <p className="text-sm text-muted-foreground">No payments due</p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}

function BalancePreviewCard({
  title,
  groups,
  names,
  placeholder,
}: {
  title: string;
  groups: DebtGroups;
  names: Map<string, string>;
  placeholder?: string;
}) {
  return (
    <Card variant="subtle" className="min-w-0 overflow-hidden rounded-xl">
      <h3 className="border-b border-border bg-muted/50 px-4 py-2.5 text-sm font-semibold">{title}</h3>
      {groups.length > 0 ? (
        <ul role="list" className="m-0 list-none divide-y divide-border px-4">
          {groups.map(({ fromPerson, toPerson, amounts }) => (
            <li key={`${fromPerson}:${toPerson}`} className="space-y-1 py-3 text-sm">
              <p className="break-words font-medium">
                {names.get(fromPerson) ?? "Former participant"} owes {names.get(toPerson) ?? "former participant"}
              </p>
              <ul role="list" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
                {amounts.map(({ currency, amount }) => (
                  <li key={currency} className="font-semibold tabular-nums">
                    {currencyCode(currency)} {formatCurrencyAmount(amount, currency)}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      ) : <p className="px-4 py-3 text-sm leading-relaxed text-muted-foreground">{placeholder ?? "No payments due."}</p>}
    </Card>
  );
}

export default function CurrencyConversion() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const {
    billItems,
    people,
    settlements,
    currencyConversion,
    loadStatus,
    loadError,
    updateCurrencyConversion,
  } = useTripWorkspace(eventId);
  const tripCurrencies = useMemo(() => getTripCurrencies(billItems, settlements), [billItems, settlements]);
  const currencies = useMemo(
    () => Array.from(new Set([
      ...tripCurrencies,
      ...(currencyConversion ? [currencyConversion.baseCurrency, ...Object.keys(currencyConversion.ratesToBase)] : []),
    ])),
    [tripCurrencies, currencyConversion],
  );
  const keepCurrenciesLabel = tripCurrencies.length === 2 ? "Keep both currencies" : "Keep all currencies";
  const locked = Boolean(currencyConversion?.lockedAt);
  const [draftBase, setDraftBase] = useState<string>();
  const [draftRates, setDraftRates] = useState<Record<string, CurrencyConversionRate>>({});
  const [saving, setSaving] = useState(false);
  const baseCurrency = locked
    ? currencyConversion!.baseCurrency
    : draftBase ?? currencyConversion?.baseCurrency ?? KEEP_CURRENCIES_SEPARATE;
  const keepingCurrenciesSeparate = baseCurrency === KEEP_CURRENCIES_SEPARATE;
  const alreadySeparate = keepingCurrenciesSeparate && !currencyConversion;
  const savedRates = currencyConversion?.baseCurrency === baseCurrency ? currencyConversion.ratesToBase : {};
  const ratesToBase = locked
    ? { ...draftRates, ...savedRates }
    : { ...savedRates, ...draftRates };
  const visibleRates = currencies.filter((currency) => currency !== baseCurrency);
  const settings = keepingCurrenciesSeparate ? null : parseCurrencyConversion({
    baseCurrency,
    ratesToBase,
    lockedAt: currencyConversion?.lockedAt ?? null,
  });
  const isComplete = keepingCurrenciesSeparate || isCurrencyConversionComplete(settings, currencies);
  const missingRates = visibleRates.filter((currency) => !settings?.ratesToBase[currency]).length;
  const before = useMemo(
    () => keepingCurrenciesSeparate ? [] : calculateDebtGroups({ billItems, settlements, people, currencyConversion }),
    [keepingCurrenciesSeparate, billItems, settlements, people, currencyConversion],
  );
  const after = isComplete ? calculateDebtGroups({ billItems, settlements, people, currencyConversion: settings }) : [];
  const names = new Map(people.map(({ id, name }) => [id, name]));

  const changeBaseCurrency = (nextBase: string) => {
    setDraftBase(nextBase);
    setDraftRates({});
  };

  const changeRate = (currency: string, key: keyof CurrencyConversionRate, value: string) => {
    const normalized = value.trim().replace(",", ".");
    setDraftRates((current) => ({
      ...current,
      [currency]: { ...(ratesToBase[currency] ?? getDefaultConversionRate()), [key]: normalized },
    }));
  };

  const save = async () => {
    if (!isComplete || saving) return;
    const tripPath = `/bill/${eventId}`;
    if (alreadySeparate) {
      navigate(tripPath, { state: { section: "summary" } });
      return;
    }
    setSaving(true);
    try {
      await updateCurrencyConversion(settings);
      toast.success(keepingCurrenciesSeparate ? "Currencies kept separate" : "Currency conversion saved");
      navigate(tripPath, { state: { section: "summary" } });
    } catch (error) {
      toast.error(isConflict(error)
        ? "The trip changed. Review the updated preview and try again."
        : "Couldn’t save currency conversion");
    } finally {
      setSaving(false);
    }
  };

  if (loadStatus === "loading") {
    return <main className="app-page py-8 text-sm text-muted-foreground">Loading conversion settings…</main>;
  }

  if (loadError || currencies.length < 2) {
    return (
      <main className="app-page min-h-dvh">
        <FormSubpageHeader
          title="Currency conversion"
          onBack={() => navigate(-1)}
          variant="compact-back"
        />
        {loadError ? (
          <InfoCallout>{loadError === "not-found"
            ? "Open the trip from its shared link first."
            : "Couldn’t load the trip. Check your connection and try again."}</InfoCallout>
        ) : (
          <IllustratedState
            className="mx-auto max-w-xs gap-3 py-6"
            illustration={
              <img
                src={`${import.meta.env.BASE_URL}illustrations/summary-empty.webp`}
                alt=""
                width={180}
                height={180}
                className="empty-state-illustration"
                decoding="async"
              />
            }
            title="No conversion needed"
            titleClassName="text-lg"
            description="Add expenses in at least two currencies to choose one currency for settling up."
            descriptionClassName="text-sm leading-relaxed"
          />
        )}
      </main>
    );
  }

  return (
    <main className="app-page min-h-dvh pb-[calc(6rem+var(--safe-area-bottom))]">
      <FormSubpageHeader
        title="Currency conversion"
        onBack={() => navigate(-1)}
        variant="compact-back"
      />
      <div className="space-y-8">
        <div className="space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            Settlement currency
          </h2>
          {locked ? (
            <div className="rounded-md border bg-card px-3 py-2.5 font-medium">{currencyLabel(baseCurrency)}</div>
          ) : (
            <CurrencyBottomSheet
              value={baseCurrency}
              onValueChange={changeBaseCurrency}
              label="Settlement currency"
              hideLabel
              usedCurrencyValues={currencies}
              availableCurrencyValues={currencies}
              emptyOption={{
                value: KEEP_CURRENCIES_SEPARATE,
                label: keepCurrenciesLabel,
                description: "Show each currency separately when settling up.",
                emoji: "💱",
              }}
            />
          )}
          {keepingCurrenciesSeparate && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Choose one currency to combine the trip’s balances.
            </p>
          )}
        </div>

        {keepingCurrenciesSeparate ? (
          <SettlementByCurrency currencies={tripCurrencies} groups={after} />
        ) : (
          <>
            <section className="space-y-3" aria-labelledby="conversion-rates-heading">
              <div className="space-y-1">
                <h2 id="conversion-rates-heading" className="text-base font-semibold text-foreground">
                  Agreed conversion rates
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {locked
                    ? "Rates used for payments are locked. You can add rates for new currencies."
                    : "Enter the rates your group agreed to use."}
                </p>
              </div>
              <Card variant="subtle" className="divide-y divide-border rounded-xl">
                {visibleRates.map((currency) => {
                  const rate = ratesToBase[currency] ?? getDefaultConversionRate();
                  const rateLocked = locked && Boolean(savedRates[currency]);
                  const sourceCode = currencyCode(currency);
                  const baseCode = currencyCode(baseCurrency);
                  return (
                    <fieldset key={currency} className="min-w-0 space-y-2 p-4" aria-label={`${sourceCode} to ${baseCode} rate`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <p className="text-sm font-semibold">{getCurrencyByValue(currency)?.fullName ?? currency}</p>
                        {rateLocked && <span className="text-sm text-muted-foreground">Locked</span>}
                      </div>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2.5">
                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor={`source-rate-${sourceCode}`}>{sourceCode}</Label>
                          <Input
                            id={`source-rate-${sourceCode}`}
                            value={rate.sourceAmount}
                            onChange={(event) => changeRate(currency, "sourceAmount", event.target.value)}
                            inputMode="decimal"
                            className="tabular-nums"
                            readOnly={rateLocked}
                            aria-label={`${sourceCode} amount for ${baseCode}`}
                          />
                        </div>
                        <span className="flex h-12 items-center text-muted-foreground" aria-hidden>=</span>
                        <div className="min-w-0 space-y-1.5">
                          <Label htmlFor={`base-rate-${sourceCode}`}>{baseCode}</Label>
                          <Input
                            id={`base-rate-${sourceCode}`}
                            value={rate.baseAmount}
                            onChange={(event) => changeRate(currency, "baseAmount", event.target.value)}
                            inputMode="decimal"
                            placeholder="0.00"
                            className="tabular-nums"
                            readOnly={rateLocked}
                            aria-label={`${baseCode} amount for ${sourceCode}`}
                          />
                        </div>
                      </div>
                    </fieldset>
                  );
                })}
              </Card>
            </section>
            <section aria-labelledby="conversion-preview" className="space-y-3">
              <h2 id="conversion-preview" className="text-base font-semibold">Balance preview</h2>
              <div className="grid items-start gap-3 sm:grid-cols-2">
                <BalancePreviewCard
                  title={`After conversion to ${currencyCode(baseCurrency)}`}
                  groups={after}
                  names={names}
                  placeholder={isComplete ? undefined : `Enter ${missingRates === 1 ? "the remaining rate" : `the remaining ${missingRates} rates`} to see the converted balances.`}
                />
                <BalancePreviewCard title="Current" groups={before} names={names} />
              </div>
            </section>
          </>
        )}
      </div>
      <FormSubpageBottomBar fixed>
        <Button
          type="button"
          className="w-full"
          onClick={() => void save()}
          disabled={!isComplete || saving}
        >
          {saving ? "Saving…" : alreadySeparate ? "Done" : keepingCurrenciesSeparate ? keepCurrenciesLabel : "Save conversion"}
        </Button>
      </FormSubpageBottomBar>
    </main>
  );
}
