import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CurrencyBottomSheet } from "@/components/form-bottom-sheets";
import {
  FormSubpageBottomBar,
  FormSubpageHeader,
} from "@/components/form-subpage-layout";
import { IconThickUpDown } from "@/components/icons/more-action-icons";
import { getCurrencyByValue } from "@/lib/currencies";
import {
  getDefaultConversionRate,
  getTripCurrencies,
  isCurrencyConversionComplete,
  type CurrencyConversionRate,
  type CurrencyConversionSettings,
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

function ratesForCurrencies(
  currencies: string[],
  baseCurrency: string,
  existing: Record<string, CurrencyConversionRate>,
) {
  return Object.fromEntries(
    currencies
      .filter((currency) => currency !== baseCurrency)
      .map((currency) => [
        currency,
        existing[currency] ?? getDefaultConversionRate(),
      ]),
  );
}

export default function CurrencyConversion() {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const {
    billItems,
    settlements,
    currencyConversion,
    eventName,
    loadStatus,
    loadError,
    updateCurrencyConversion,
  } = useTripWorkspace(eventId);
  const currencies = useMemo(
    () => getTripCurrencies(billItems, settlements),
    [billItems, settlements],
  );
  const keepCurrenciesLabel =
    currencies.length === 2 ? "Keep both currencies" : "Keep all currencies";
  const [baseCurrency, setBaseCurrency] = useState(KEEP_BOTH_CURRENCIES);
  const [ratesToBase, setRatesToBase] = useState<
    Record<string, CurrencyConversionRate>
  >({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (currencies.length < 2) return;
    const nextBase = currencies.includes(currencyConversion?.baseCurrency ?? "")
      ? currencyConversion!.baseCurrency
      : KEEP_BOTH_CURRENCIES;
    setBaseCurrency(nextBase);
    setRatesToBase(
      nextBase === KEEP_BOTH_CURRENCIES
        ? {}
        : ratesForCurrencies(currencies, nextBase, currencyConversion?.ratesToBase ?? {}),
    );
  }, [currencies, currencyConversion]);

  const settings: CurrencyConversionSettings = {
    baseCurrency,
    ratesToBase,
    lockedAt: currencyConversion?.lockedAt ?? null,
  };
  const keepingBothCurrencies = baseCurrency === KEEP_BOTH_CURRENCIES;
  const isComplete =
    keepingBothCurrencies || isCurrencyConversionComplete(settings, currencies);

  const changeBaseCurrency = (nextBase: string) => {
    setBaseCurrency(nextBase);
    setRatesToBase(
      nextBase === KEEP_BOTH_CURRENCIES
        ? {}
        : ratesForCurrencies(currencies, nextBase, {}),
    );
  };

  const changeRate = (
    currency: string,
    key: keyof CurrencyConversionRate,
    value: string,
  ) => {
    setRatesToBase((current) => ({
      ...current,
      [currency]: {
        ...(current[currency] ?? getDefaultConversionRate()),
        [key]: value,
      },
    }));
  };

  const save = async () => {
    if (!isComplete) {
      toast.error("Enter a positive value on both sides of every rate.");
      return;
    }
    setSaving(true);
    try {
      await updateCurrencyConversion(keepingBothCurrencies ? null : settings);
      toast.success(
        keepingBothCurrencies
          ? "Currencies kept separate"
          : "Currency conversion saved",
      );
      navigate(`/bill/${eventId}`);
    } catch {
      toast.error("Couldn’t save currency conversion");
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
          Add bills or settlements in at least two currencies to set a settlement currency.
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
          <p className="text-sm leading-relaxed text-muted-foreground">
            {keepingBothCurrencies
              ? "Choose a trip currency only if your group wants to settle in one currency."
              : "Everyone will see settlement amounts in this currency."}
          </p>
        </div>

        {!keepingBothCurrencies ? (
          <section className="space-y-4" aria-labelledby="conversion-rates-heading">
            <div>
              <h2 id="conversion-rates-heading" className="text-base font-semibold text-foreground">
                Define conversion rates
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Manually define the rates your group agrees to use. You can adjust them anytime later.
              </p>
            </div>
            {currencies
              .filter((currency) => currency !== baseCurrency)
              .map((currency) => {
                const rate = ratesToBase[currency] ?? getDefaultConversionRate();
                return (
                  <Card key={currency} className="space-y-4 p-4">
                    <p className="font-medium text-foreground">
                      {currencyLabel(currency)} to {currencyLabel(baseCurrency)}
                    </p>
                    <div className="space-y-5">
                      <div className="relative">
                        <Input
                          value={rate.sourceAmount}
                          onChange={(event) =>
                            changeRate(currency, "sourceAmount", event.target.value)
                          }
                          inputMode="decimal"
                          className="h-12 pr-16 text-base tabular-nums"
                          aria-label={`${currencyLabel(currency)} amount`}
                        />
                        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-medium text-muted-foreground">
                          {getCurrencyByValue(currency)?.iso ?? currency}
                        </span>
                      </div>

                      <div className="relative flex h-6 items-center justify-center" aria-hidden>
                        <span className="absolute h-px w-1/5 max-w-20 bg-border/35" />
                        <span className="relative flex size-9 items-center justify-center rounded-full border border-border/50 bg-card text-muted-foreground shadow-sm">
                          <IconThickUpDown className="size-4" />
                        </span>
                      </div>

                      <div className="relative">
                        <Input
                          value={rate.baseAmount}
                          onChange={(event) =>
                            changeRate(currency, "baseAmount", event.target.value)
                          }
                          inputMode="decimal"
                          placeholder="Enter rate"
                          className="h-12 pr-16 text-base tabular-nums"
                          aria-label={`${currencyLabel(baseCurrency)} amount`}
                        />
                        <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm font-medium text-muted-foreground">
                          {getCurrencyByValue(baseCurrency)?.iso ?? baseCurrency}
                        </span>
                      </div>
                    </div>
                  </Card>
                );
              })}
          </section>
        ) : null}

        {!keepingBothCurrencies ? (
          <p className="rounded-lg bg-muted/45 px-3 py-2 text-sm leading-relaxed text-muted-foreground">
            These are manual rates for {eventName.trim() || "this trip"}. ChopChop does not fetch live exchange rates.
          </p>
        ) : null}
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
