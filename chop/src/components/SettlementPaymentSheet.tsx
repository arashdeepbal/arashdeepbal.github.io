import { useId, useState } from "react";
import { FormBottomSheet } from "@/components/bottom-sheet-layout";
import { IconSettleCheck } from "@/components/icons/settle-check-icon";
import { Button } from "@/components/ui/button";
import { InfoCallout } from "@/components/ui/info-callout";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BalanceChangedError, type PaymentRequest } from "@/hooks/use-trip-workspace";
import { getCurrencyByValue } from "@/lib/currencies";
import { amountInMinorUnits, formatCurrencyAmount, getCurrencyFractionDigits } from "@/lib/format-amount";
import { TripAmountPrecisionError } from "@/services/database";

interface SettlementPaymentSheetProps {
  payment: Omit<PaymentRequest, "amount"> | null;
  payerName: string;
  recipientName: string;
  onClose: () => void;
  onConfirm: (payment: PaymentRequest) => Promise<void>;
}

const paymentModes = [
  { value: "full", label: "Fully paid" },
  { value: "partial", label: "Partially paid" },
] as const;

export function SettlementPaymentSheet({
  payment,
  payerName,
  recipientName,
  onClose,
  onConfirm,
}: SettlementPaymentSheetProps) {
  const inputId = useId();
  const currencyId = `${inputId}-currency`;
  const amountHelpId = `${inputId}-help`;
  const [mode, setMode] = useState<"full" | "partial">("full");
  const [partialAmount, setPartialAmount] = useState("");
  const [saveError, setSaveError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const currency = payment?.currency ?? "";
  const currencyLabel = getCurrencyByValue(currency)?.iso ?? currency;
  const digits = getCurrencyFractionDigits(currency);
  const scale = 10 ** digits;
  const balance = payment?.displayedBalance ?? 0;
  const balanceUnits = Math.round(balance * scale);
  const partialUnits = amountInMinorUnits(partialAmount, digits);
  const validPartial = partialUnits !== null && partialUnits > 0 && partialUnits < balanceUnits;
  const amountToRecord = mode === "full" ? balance : validPartial ? partialUnits / scale : null;
  const formatPaymentAmount = (amount: number) => `${currencyLabel} ${formatCurrencyAmount(amount, currency)}`;
  const formattedBalance = formatPaymentAmount(balance);
  const hasPartialAmount = partialAmount.trim().length > 0;
  const showDecimalHint = digits > 0 && !hasPartialAmount;

  let amountError = "";
  if (mode === "partial" && hasPartialAmount && !validPartial) {
    amountError = partialUnits === null
      ? `Check the amount in ${currencyLabel}. For thousands, use a space (1 234).`
      : `Enter an amount greater than zero and less than ${formattedBalance}.`;
  }

  const close = () => {
    setMode("full");
    setPartialAmount("");
    setSaveError("");
    onClose();
  };

  const recordPayment = async () => {
    if (!payment || amountToRecord === null || amountToRecord <= 0 || submitting) return;
    setSubmitting(true);
    setSaveError("");
    try {
      await onConfirm({ ...payment, amount: amountToRecord });
      close();
    } catch (error) {
      if (error instanceof BalanceChangedError) {
        close();
      } else {
        setSaveError(error instanceof TripAmountPrecisionError
          ? error.message
          : "Couldn’t record the payment. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormBottomSheet
      open={payment !== null}
      onOpenChange={(open) => {
        if (!open && !submitting) close();
      }}
      title="Mark as paid?"
      description="Choose whether the full balance or part of it was paid."
      submitting={submitting}
      fitVisualViewport
      bodyClassName="space-y-4"
      actions={
        <Button
          type="button"
          className="w-full gap-2 font-semibold"
          disabled={!payment || submitting || amountToRecord === null || amountToRecord <= 0}
          onClick={() => void recordPayment()}
        >
          {!submitting && <IconSettleCheck className="size-4" />}
          {submitting ? "Saving…" : "Paid"}
        </Button>
      }
    >
      {payment && (
        <>
          <InfoCallout>
            {payerName} owes {recipientName} <strong className="font-semibold">{formattedBalance}</strong>.
          </InfoCallout>
          <ToggleGroup
            type="single"
            aria-label="Payment amount"
            value={mode}
            onValueChange={(value) => {
              if (value !== "full" && value !== "partial") return;
              setMode(value);
              setSaveError("");
            }}
            disabled={submitting}
            className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
          >
            {paymentModes.map(({ value, label }) => (
              <ToggleGroupItem
                key={value}
                value={value}
                disabled={value === "partial" && balanceUnits <= 1}
                className="min-h-11 min-w-0 px-2 text-sm font-semibold text-muted-foreground data-[state=on]:bg-card data-[state=on]:text-primary data-[state=on]:shadow-sm"
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {mode === "partial" && (
            <div className="space-y-2">
              <Label htmlFor={inputId} className="font-semibold">Amount paid</Label>
              <div className="flex items-center rounded-md border border-input bg-card focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
                <span id={currencyId} className="shrink-0 border-r border-border px-3 text-sm font-semibold text-muted-foreground">
                  {currencyLabel}
                </span>
                <Input
                  id={inputId}
                  className="min-w-0 border-0 bg-transparent tabular-nums focus-visible:ring-0 focus-visible:ring-offset-0"
                  inputMode={digits === 0 ? "numeric" : "decimal"}
                  value={partialAmount}
                  disabled={submitting}
                  onChange={(event) => {
                    setPartialAmount(event.target.value);
                    setSaveError("");
                  }}
                  aria-invalid={Boolean(amountError)}
                  aria-describedby={amountError || showDecimalHint ? `${currencyId} ${amountHelpId}` : currencyId}
                />
              </div>
              {amountError ? (
                <p id={amountHelpId} className="text-sm text-destructive-action">{amountError}</p>
              ) : showDecimalHint && (
                <p id={amountHelpId} className="text-sm text-muted-foreground">Use a dot or comma for decimals, like 50.50 or 50,50.</p>
              )}
            </div>
          )}
          <div aria-live="polite" aria-atomic="true">
            {mode === "full" ? (
              <dl className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Amount to record</dt>
                <dd className="font-semibold tabular-nums">{formattedBalance}</dd>
              </dl>
            ) : validPartial && (
              <dl className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Remaining balance</dt>
                <dd className="font-semibold tabular-nums">{formatPaymentAmount((balanceUnits - partialUnits) / scale)}</dd>
              </dl>
            )}
          </div>
          {saveError && <p role="alert" className="text-sm text-destructive-action">{saveError}</p>}
        </>
      )}
    </FormBottomSheet>
  );
}
