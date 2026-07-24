import { getCurrencyFractionDigits } from "@/lib/format-amount";
import type { BillItem, PersonSplit } from "@/types";

export type CurrencyConversionRate = {
  sourceAmount: string;
  baseAmount: string;
};

export type CurrencyConversionSettings = {
  baseCurrency: string;
  ratesToBase: Record<string, CurrencyConversionRate>;
  lockedAt: string | null;
};

type SettlementRecord = {
  currency: string;
  amount: number;
  from_person_id: string;
  to_person_id: string;
};

function isPositiveDecimal(value: unknown): value is string {
  const amount = typeof value === "string" ? Number(value.trim()) : NaN;
  return (
    typeof value === "string" &&
    /^\d*(?:\.\d+)?$/.test(value.trim()) &&
    Number.isFinite(amount) &&
    amount > 0
  );
}

export function parseCurrencyConversion(
  value: unknown,
): CurrencyConversionSettings | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.baseCurrency !== "string") return null;
  if (!candidate.ratesToBase || typeof candidate.ratesToBase !== "object") {
    return null;
  }

  const ratesToBase: Record<string, CurrencyConversionRate> = {};
  for (const [currency, rate] of Object.entries(
    candidate.ratesToBase as Record<string, unknown>,
  )) {
    if (!rate || typeof rate !== "object" || Array.isArray(rate)) continue;
    const pair = rate as Record<string, unknown>;
    if (
      isPositiveDecimal(pair.sourceAmount) &&
      isPositiveDecimal(pair.baseAmount)
    ) {
      ratesToBase[currency] = {
        sourceAmount: pair.sourceAmount.trim(),
        baseAmount: pair.baseAmount.trim(),
      };
    }
  }

  return {
    baseCurrency: candidate.baseCurrency,
    ratesToBase,
    lockedAt: typeof candidate.lockedAt === "string" ? candidate.lockedAt : null,
  };
}

export function getTripCurrencies(
  billItems: Pick<BillItem, "currency">[],
  settlements: Pick<SettlementRecord, "currency">[] = [],
) {
  return [
    ...new Set([
      ...billItems.map((item) => item.currency),
      ...settlements.map((settlement) => settlement.currency),
    ]),
  ].sort((a, b) => a.localeCompare(b));
}

export function getDefaultConversionRate(): CurrencyConversionRate {
  return { sourceAmount: "1", baseAmount: "" };
}

export function isCurrencyConversionComplete(
  settings: CurrencyConversionSettings | null | undefined,
  currencies: string[],
) {
  if (!settings || !currencies.includes(settings.baseCurrency)) return false;
  return currencies.every((currency) => {
    if (currency === settings.baseCurrency) return true;
    const rate = settings.ratesToBase[currency];
    return Boolean(
      rate &&
        isPositiveDecimal(rate.sourceAmount) &&
        isPositiveDecimal(rate.baseAmount),
    );
  });
}

function roundCurrencyAmount(value: number, currency: string) {
  const factor = 10 ** getCurrencyFractionDigits(currency);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function convertCurrencyAmount(
  amount: number,
  currency: string,
  settings: CurrencyConversionSettings,
) {
  if (!Number.isFinite(amount)) return null;
  if (currency === settings.baseCurrency) return amount;
  const rate = settings.ratesToBase[currency];
  if (!rate) return null;
  const sourceAmount = Number(rate.sourceAmount);
  const baseAmount = Number(rate.baseAmount);
  if (!Number.isFinite(sourceAmount) || !Number.isFinite(baseAmount) || sourceAmount <= 0 || baseAmount <= 0) {
    return null;
  }
  const convertedAmount = (amount * baseAmount) / sourceAmount;
  return Number.isFinite(convertedAmount)
    ? roundCurrencyAmount(convertedAmount, settings.baseCurrency)
    : null;
}

function convertSplits(
  splits: PersonSplit[] | undefined,
  total: number,
  currency: string,
  settings: CurrencyConversionSettings,
) {
  if (!splits?.length) return undefined;
  const convertedTotal = convertCurrencyAmount(total, currency, settings);
  if (convertedTotal == null) return undefined;
  const converted = splits.map((split) => ({
    ...split,
    amount: convertCurrencyAmount(split.amount, currency, settings) ?? 0,
  }));
  const convertedSum = converted.reduce((sum, split) => sum + split.amount, 0);
  const finalSplit = converted.at(-1);
  if (finalSplit) {
    finalSplit.amount = roundCurrencyAmount(
      finalSplit.amount + (convertedTotal - convertedSum),
      settings.baseCurrency,
    );
  }
  return converted;
}

/** Convert every expense and payment into the trip's agreed settlement currency. */
export function convertTripBalancesToBase({
  billItems,
  settlements,
  settings,
}: {
  billItems: BillItem[];
  settlements: SettlementRecord[];
  settings: CurrencyConversionSettings;
}) {
  const convertedBillItems = billItems.map((item) => {
    const amount = convertCurrencyAmount(item.amount, item.currency, settings);
    if (amount == null) return item;
    return {
      ...item,
      amount,
      currency: settings.baseCurrency,
      personSplits: convertSplits(
        item.personSplits,
        item.amount,
        item.currency,
        settings,
      ),
    };
  });
  const convertedSettlements = settlements.map((settlement) => {
    const amount = convertCurrencyAmount(
      settlement.amount,
      settlement.currency,
      settings,
    );
    return amount == null
      ? settlement
      : { ...settlement, amount, currency: settings.baseCurrency };
  });
  return { billItems: convertedBillItems, settlements: convertedSettlements };
}
