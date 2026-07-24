import { describe, expect, it } from "vitest";
import {
  convertCurrencyAmount,
  getTripCurrencies,
  isCurrencyConversionComplete,
  parseCurrencyConversion,
} from "@/lib/currency-conversion";

const settings = {
  baseCurrency: "฿",
  ratesToBase: {
    $: { sourceAmount: "1", baseAmount: "33.5" },
  },
  lockedAt: null,
};

describe("manual currency conversion", () => {
  it("accepts a two-sided manually agreed rate", () => {
    expect(isCurrencyConversionComplete(settings, ["$", "฿"])).toBe(true);
    expect(convertCurrencyAmount(12, "$", settings)).toBe(402);
  });

  it("uses the base currency without conversion", () => {
    expect(convertCurrencyAmount(420, "฿", settings)).toBe(420);
  });

  it("includes currencies from historical settlements in conversion setup", () => {
    expect(
      getTripCurrencies(
        [{ currency: "USD" }],
        [{ currency: "EUR" }],
      ),
    ).toEqual(["EUR", "USD"]);
  });

  it("rejects incomplete stored settings", () => {
    expect(
      parseCurrencyConversion({
        baseCurrency: "฿",
        ratesToBase: { $: { sourceAmount: "1", baseAmount: "" } },
      }),
    ).toEqual({ baseCurrency: "฿", ratesToBase: {}, lockedAt: null });
  });

  it("rejects rates that cannot be represented as finite numbers", () => {
    const unrepresentableRate = "9".repeat(400);
    const invalidSettings = {
      ...settings,
      ratesToBase: {
        $: { sourceAmount: "1", baseAmount: unrepresentableRate },
      },
    };

    expect(isCurrencyConversionComplete(invalidSettings, ["$", "฿"])).toBe(false);
    expect(convertCurrencyAmount(1, "$", invalidSettings)).toBeNull();
  });
});
