import { getCurrencyByValue } from "@/lib/currencies";

const displayAmountFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: true,
});

/** Format a stored price for display while preserving the app's two-decimal convention. */
export function formatAmount(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? displayAmountFormatter.format(value)
    : "";
}

// Keep the app and ledger API on the same precisions across browser ICU versions.
const wholeUnitCurrencies = new Set([
  "BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF",
  "UGX", "UYI", "VND", "VUV", "XAF", "XOF", "XPF",
]);
const threeDigitCurrencies = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

/** Return the ISO 4217 minor-unit precision for a stored currency value. */
export function getCurrencyFractionDigits(currencyValue: string): number {
  const iso = getCurrencyByValue(currencyValue)?.iso ?? currencyValue;
  if (wholeUnitCurrencies.has(iso)) return 0;
  if (threeDigitCurrencies.has(iso)) return 3;
  return iso === "CLF" || iso === "UYW" ? 4 : 2;
}

/** Format a stored value with thousands separators and its currency's precision. */
export function formatCurrencyAmount(
  value: number | null | undefined,
  currencyValue: string,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  const digits = getCurrencyFractionDigits(currencyValue);
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: true,
  }).format(value);
}

/** Parse a price input that may contain thousands separators. */
export function parseAmountInput(value: string): number {
  return Number.parseFloat(value.replace(/,/g, ""));
}

/**
 * Strip visual separators while a price is being edited.
 * Returns null when the proposed value is not a valid in-progress decimal.
 */
export function normalizeAmountInput(value: string): string | null {
  const normalized = value.replace(/,/g, "").trim();
  return /^\d*(?:\.\d*)?$/.test(normalized) ? normalized : null;
}

/** Normalize a typed amount without guessing how an ambiguous separator was used. */
export function normalizeBillAmount(value: string): string | null {
  const text = value.trim().replace(/[\u00a0\u202f]/g, " ");
  if (/^\d*(?:\.\d*)?$/.test(text)) return text;
  if (/^\d{1,3}(?: \d{3})+(?:[.,]\d*)?$/.test(text)) {
    return text.replace(/ /g, "").replace(",", ".");
  }
  if (/^\d{1,3}(?:,\d{3})+\.\d*$/.test(text) || /^\d{1,3}(?:,\d{3}){2,}$/.test(text)) {
    return text.replace(/,/g, "");
  }
  if (/^\d{1,3}(?:\.\d{3})+,\d*$/.test(text)) {
    return text.replace(/\./g, "").replace(",", ".");
  }
  if (/^\d*,\d*$/.test(text)) {
    const [whole, fraction] = text.split(",");
    if (whole.length > 0 && whole.length <= 3 && fraction.length === 3) return null;
    return `${whole}.${fraction}`;
  }
  return null;
}

/** Parse a decimal into exact minor units, enforcing the requested precision. */
export function amountInMinorUnits(value: string, digits: number): number | null {
  const normalized = normalizeBillAmount(value);
  if (!normalized || !/\d/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  if (fraction.length > digits) return null;
  const units = Number(whole + fraction.padEnd(digits, "0"));
  return Number.isSafeInteger(units) && units <= 99_999_999 * 10 ** digits ? units : null;
}

/** Add thousands separators to an editable price without forcing trailing zeroes. */
export function formatAmountInput(value: string): string {
  const normalized = normalizeAmountInput(value);
  if (normalized == null || normalized === "") return value;

  const [rawInteger, fraction] = normalized.split(".");
  const integer = (rawInteger || "0").replace(/^0+(?=\d)/, "");
  const groupedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

  return fraction === undefined
    ? groupedInteger
    : `${groupedInteger}.${fraction}`;
}
