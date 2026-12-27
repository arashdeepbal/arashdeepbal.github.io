import { getCurrencyFractionDigits } from "@/lib/format-amount";
import type { BillItem } from "@/types";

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
    /^\d{0,10}(?:\.\d{1,10})?$/.test(value.trim()) &&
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
