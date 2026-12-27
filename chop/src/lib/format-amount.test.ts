import { amountInMinorUnits } from "@/lib/format-amount";
import { describe, expect, it } from "vitest";
import { formatCurrencyAmount, getCurrencyFractionDigits } from "@/lib/format-amount";

describe("currency-aware amount formatting", () => {
  it("keeps two decimals for US dollars", () => {
    expect(getCurrencyFractionDigits("$")).toBe(2);
    expect(formatCurrencyAmount(1234.5, "$")).toBe("1,234.50");
  });

  it("uses zero decimals for Vietnamese dong", () => {
    expect(getCurrencyFractionDigits("₫")).toBe(0);
    expect(formatCurrencyAmount(1_234_567, "₫")).toBe("1,234,567");
  });
});

describe("currency amount entry", () => {
  it("reads a decimal comma without multiplying the amount", () => {
    expect(amountInMinorUnits("12,50", 2)).toBe(1250);
    expect(amountInMinorUnits("1.234,56", 2)).toBe(123456);
    expect(amountInMinorUnits("1,234.56", 2)).toBe(123456);
  });

  it("rejects ambiguous or over-precise entries", () => {
    expect(amountInMinorUnits("12,500", 2)).toBeNull();
    expect(amountInMinorUnits("12.50", 0)).toBeNull();
    expect(amountInMinorUnits("12.345", 3)).toBe(12345);
    expect(amountInMinorUnits("12.3456", 3)).toBeNull();
    expect(amountInMinorUnits(".", 2)).toBeNull();
  });
});
