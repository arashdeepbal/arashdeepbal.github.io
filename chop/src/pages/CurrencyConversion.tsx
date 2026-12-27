import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { InfoCallout } from "@/components/ui/info-callout";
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

const KEEP_BOTH_CURRENCIES = "__keep_both_currencies__";

function currencyLabel(currency: string) {
  const definition = getCurrencyByValue(currency);
  return definition
    ? `${definition.flag} ${definition.iso} (${definition.symbol})`
    : currency;
}

function currencyCode(value: string) {
  return getCurrencyByValue(value)?.iso ?? value;
}

export default function CurrencyConversion() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const {
    billItems,
    people,
    settlements,
    currencyConversion,
    eventName,
    loadStatus,
    loadError,
    revision,
    updateCurrencyConversion,
  } = useTripWorkspace(eventId);
  const currencies = useMemo(
    () => Array.from(new Set([
      ...getTripCurrencies(billItems, settlements),
      ...(currencyConversion ? [currencyConversion.baseCurrency, ...Object.keys(currencyConversion.ratesToBase)] : []),
    ])),
    [billItems, settlements, currencyConversion],
  );
  const keepCurrenciesLabel = currencies.length === 2 ? "Keep both currencies" : "Keep all currencies";
  const locked = Boolean(currencyConversion?.lockedAt);
  const [draftBase, setDraftBase] = useState<string>();
  const [draftRates, setDraftRates] = useState<Record<string, CurrencyConversionRate>>({});
  const [saving, setSaving] = useState(false);
  const baseCurrency = locked
    ? currencyConversion!.baseCurrency
    : draftBase ?? currencyConversion?.baseCurrency ?? KEEP_BOTH_CURRENCIES;
  const keepingBothCurrencies = baseCurrency === KEEP_BOTH_CURRENCIES;
  const savedRates = currencyConversion?.baseCurrency === baseCurrency ? currencyConversion.ratesToBase : {};
  const ratesToBase = locked
    ? { ...draftRates, ...savedRates }
    : { ...savedRates, ...draftRates };
  const visibleRates = currencies.filter((currency) => currency !== baseCurrency);
  const settings = keepingBothCurrencies ? null : parseCurrencyConversion({
    baseCurrency,
    ratesToBase,
    lockedAt: currencyConversion?.lockedAt ?? null,
  });
  const isComplete = keepingBothCurrencies || isCurrencyConversionComplete(settings, currencies);
  const before = calculateDebtGroups({ billItems, settlements, people, currencyConversion });
  const after = isComplete ? calculateDebtGroups({ billItems, settlements, people, currencyConversion: settings }) : [];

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
    setSaving(true);
    try {
      await updateCurrencyConversion(settings, revision);
      toast.success(keepingBothCurrencies ? "Currencies kept separate" : "Currency conversion saved");
      navigate(`/bill/${eventId}`, { state: { section: "summary" } });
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
      <main className="app-page py-8">
        <FormSubpageHeader
          title="Currency conversion"
          onBack={() => navigate(-1)}
          variant="compact-back"
        />
        <p className="pt-8 text-sm text-muted-foreground">
          {loadError === "not-found"
            ? "Open the trip from its shared link first."
            : loadError === "unavailable"
              ? "Couldn’t load the trip. Check your connection and try again."
              : "Add bills or payments in two currencies to set a settlement currency."}
        </p>
      </main>
    );
  }

  return (
    <main className="app-page min-h-dvh pb-28">
      <FormSubpageHeader
        title="Currency conversion"
        onBack={() => navigate(-1)}
        variant="compact-back"
      />
      <div className="space-y-8 py-6">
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
                value: KEEP_BOTH_CURRENCIES,
                label: keepCurrenciesLabel,
                description: "Show each currency separately when settling up.",
                emoji: "💱",
              }}
            />
          )}
          <p className="text-sm leading-relaxed text-muted-foreground">
            {locked ? "Rates used for payments are locked. You can add rates for new currencies."
              : "Choose a settlement currency if the group wants to pay in one currency."}
          </p>
        </div>

        {!keepingBothCurrencies ? (
          <section className="space-y-4" aria-labelledby="conversion-rates-heading">
            <h2 id="conversion-rates-heading" className="text-base font-semibold text-foreground">
              Agreed conversion rates
            </h2>
            {visibleRates.map((currency) => {
              const rate = ratesToBase[currency] ?? getDefaultConversionRate();
              const rateLocked = locked && Boolean(savedRates[currency]);
              const sourceCode = currencyCode(currency);
              const baseCode = currencyCode(baseCurrency);
              return (
                <Card key={currency} className="space-y-3 p-4">
                  <p className="font-medium">{sourceCode} to {baseCode}{rateLocked && " · Locked"}</p>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={`source-rate-${sourceCode}`}>{sourceCode} amount</Label>
                      <Input
                        id={`source-rate-${sourceCode}`}
                        value={rate.sourceAmount}
                        onChange={(event) => changeRate(currency, "sourceAmount", event.target.value)}
                        inputMode="decimal"
                        readOnly={rateLocked}
                        aria-label={`${sourceCode} amount for ${baseCode}`}
                      />
                    </div>
                    <span className="pb-3.5 text-muted-foreground" aria-hidden>=</span>
                    <div className="space-y-1.5">
                      <Label htmlFor={`base-rate-${sourceCode}`}>{baseCode} amount</Label>
                      <Input
                        id={`base-rate-${sourceCode}`}
                        value={rate.baseAmount}
                        onChange={(event) => changeRate(currency, "baseAmount", event.target.value)}
                        inputMode="decimal"
                        placeholder="Enter rate"
                        readOnly={rateLocked}
                        aria-label={`${baseCode} amount for ${sourceCode}`}
                      />
                    </div>
                  </div>
                  {settings?.ratesToBase[currency] && (
                    <p className="text-sm tabular-nums text-muted-foreground">
                      {rate.sourceAmount} {sourceCode} = {rate.baseAmount} {baseCode}
                    </p>
                  )}
                </Card>
              );
            })}
          </section>
        ) : null}

        {!keepingBothCurrencies ? (
          <InfoCallout>
            These are manual rates for {eventName.trim() || "this trip"}. ChopChop does not fetch live exchange rates.
          </InfoCallout>
        ) : null}
        <section aria-labelledby="conversion-preview" className="space-y-3">
          <h2 id="conversion-preview" className="text-base font-semibold">Balance preview</h2>
          {isComplete ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[{ label: "Current", groups: before }, { label: "After saving", groups: after }].map(({ label, groups }) => (
                <Card key={label} className="space-y-2 p-4 text-sm">
                  <h3 className="font-semibold">{label}</h3>
                  {groups.length ? (
                    <ul className="space-y-2">
                      {groups.map(({ fromPerson, toPerson, amounts }) => (
                        <li key={`${fromPerson}:${toPerson}`}>
                          <p>{people.find((person) => person.id === fromPerson)?.name ?? "Former participant"} owes{" "}
                            {people.find((person) => person.id === toPerson)?.name ?? "former participant"}</p>
                          <p className="text-muted-foreground">
                            {amounts.map(({ currency, amount }) =>
                              `${currencyCode(currency)} ${formatCurrencyAmount(amount, currency)}`
                            ).join(" · ")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-muted-foreground">No outstanding balances</p>}
                </Card>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">Enter a positive amount on both sides of each rate to preview the balances.</p>}
        </section>
      </div>
      <FormSubpageBottomBar fixed>
        <Button
          type="button"
          className="w-full"
          onClick={() => void save()}
          disabled={!isComplete || saving}
        >
          {saving ? "Saving…" : keepingBothCurrencies ? keepCurrenciesLabel : "Save conversion"}
        </Button>
      </FormSubpageBottomBar>
    </main>
  );
}
