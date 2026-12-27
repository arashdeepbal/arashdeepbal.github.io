import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ArrowRight, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmBottomSheet } from "@/components/ConfirmBottomSheet";
import { IconSettleCheck } from "@/components/icons/settle-check-icon";
import { IconWarningTriangle } from "@/components/icons/more-action-icons";
import { BillItem, Person } from "@/types";
import { toast } from "@/lib/app-toast";
import { type IndividualSettlement, TripAmountPrecisionError } from "@/services/database";
import { amountInMinorUnits, formatCurrencyAmount, getCurrencyFractionDigits } from "@/lib/format-amount";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InfoCallout } from "@/components/ui/info-callout";
import { BalanceChangedError, type PaymentRequest } from "@/hooks/use-trip-workspace";
import { REMOVED_PARTICIPANT_LABEL } from "@/lib/participant-avatar";
import { calculateDebtGroups } from "@/lib/calculate-debt-groups";
import { ParticipantIdentity } from "@/components/ParticipantIdentity";
import { SectionHeading } from "@/components/section-heading";
import { IllustratedState } from "@/components/IllustratedState";
import {
  getSettlementRequestMessage,
  shareSettlementRequest,
} from "@/lib/share-trip";
import {
  getTripCurrencies,
  isCurrencyConversionComplete,
  type CurrencyConversionSettings,
} from "@/lib/currency-conversion";
import { getCurrencyByValue } from "@/lib/currencies";

interface BillSummaryProps {
  tripName: string;
  currencyConversion?: CurrencyConversionSettings | null;
  onOpenCurrencyConversion: () => void;
  billItems: BillItem[];
  people: Person[];
  settlements: IndividualSettlement[];
  onSettleIndividual?: (payment: PaymentRequest) => Promise<IndividualSettlement>;
  onRemoveSettlement?: (settlementId: string) => Promise<void>;
  /** True when there is at least one debtor→creditor line to show (drives trip header title). */
  onDebtSplitsChange?: (hasDebts: boolean) => void;
}

export default function BillSummary({
  tripName,
  currencyConversion,
  onOpenCurrencyConversion,
  billItems,
  people,
  settlements,
  onSettleIndividual,
  onRemoveSettlement,
  onDebtSplitsChange,
}: BillSummaryProps) {
  const [settlingItems, setSettlingItems] = useState<Set<string>>(new Set());
  const [settlementToConfirm, setSettlementToConfirm] = useState<Omit<PaymentRequest, "amount"> | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentError, setPaymentError] = useState("");
  const tripCurrencies = useMemo(
    () => getTripCurrencies(billItems, settlements),
    [billItems, settlements],
  );
  const hasCompleteCurrencyConversion = isCurrencyConversionComplete(
    currencyConversion,
    tripCurrencies,
  );
  const settlementCurrencyLabel = currencyConversion
    ? getCurrencyByValue(currencyConversion.baseCurrency)?.iso ?? currencyConversion.baseCurrency
    : null;
  const needsConversionSetup = Boolean(
    currencyConversion && !hasCompleteCurrencyConversion && tripCurrencies.length > 1,
  );
  const debtsByPersonPair = useMemo(
    () =>
      calculateDebtGroups({
        billItems,
        people,
        settlements,
        currencyConversion,
      }),
    [
      billItems,
      currencyConversion,
      people,
      settlements,
    ],
  );

  const settlementsNewestFirst = useMemo(
    () =>
      [...settlements].sort(
        (a, b) =>
          new Date(b.settled_at).getTime() - new Date(a.settled_at).getTime()
      ),
    [settlements]
  );

  useEffect(() => {
    const hasDebts = billItems.length > 0 && debtsByPersonPair.length > 0;
    onDebtSplitsChange?.(hasDebts);
  }, [billItems.length, debtsByPersonPair.length, onDebtSplitsChange]);

  const getPersonById = (id: string) => {
    return people.find(p => p.id === id);
  };
  const handleShareSettlementRequest = async (
    fromPersonId: string,
    toPersonId: string,
    currency: string,
    amount: number,
  ) => {
    const fromPersonName = getPersonById(fromPersonId)?.name ?? REMOVED_PARTICIPANT_LABEL;
    const toPersonName = getPersonById(toPersonId)?.name ?? REMOVED_PARTICIPANT_LABEL;
    const message = getSettlementRequestMessage({
      fromPersonName,
      toPersonName,
      formattedAmount: `${currency}${formatCurrencyAmount(amount, currency)}`,
      tripName,
    });
    try {
      const result = await shareSettlementRequest({ message });
      if (result === "copied") {
        toast.success("Settlement request copied", {
          id: "share-settlement-request",
        });
      }
    } catch {
      toast.error("Couldn’t share this settlement request", {
        id: "share-settlement-request",
      });
    }
  };
  const handleIndividualSettle = async (payment: PaymentRequest) => {
    const settleKey = `${payment.fromPersonId}-${payment.toPersonId}-${payment.currency}`;
    if (settlingItems.has(settleKey) || !onSettleIndividual) return;
    setSettlingItems(prev => new Set(prev).add(settleKey));
    try {
      const settlement = await onSettleIndividual(payment);
      toast.success("Payment recorded", {
        id: settleKey,
        duration: 5000,
        description: payment.amount < payment.displayedBalance ? "The remaining amount is still pending." : undefined,
        action: onRemoveSettlement
          ? {
              label: "Undo",
              onClick: () => {
                void onRemoveSettlement(settlement.id)
                  .then(() =>
                    toast.success("Settlement undone", { id: settleKey })
                  )
                  .catch(() => undefined);
              },
            }
          : undefined,
      });
    } catch (error) {
      if (error instanceof BalanceChangedError) {
        toast.error(error.message, { id: settleKey });
        setSettlementToConfirm(null);
      } else {
        setPaymentError(error instanceof TripAmountPrecisionError
          ? error.message
          : "Couldn’t record the payment. Please try again.");
      }
      throw error;
    } finally {
      setSettlingItems(prev => {
        const newSet = new Set(prev);
        newSet.delete(settleKey);
        return newSet;
      });
    }
  };
  if (billItems.length === 0 && settlements.length === 0) {
    return (
      <IllustratedState
        className="gap-4 py-8"
        illustration={
          <img
            src={`${import.meta.env.BASE_URL}illustrations/summary-empty.webp`}
            alt=""
            width={240}
            height={134}
            className="h-auto w-[240px] max-w-full object-contain"
            decoding="async"
            loading="lazy"
          />
        }
        description="Your summary will appear after you add your first bill."
      />
    );
  }

  const showAllSettledState =
    debtsByPersonPair.length === 0 &&
    (billItems.length > 0 || settlements.length > 0);

  return (
    <div className="space-y-6">
      {needsConversionSetup && settlementCurrencyLabel ? (
        <section
          className="flex items-center justify-between gap-3 rounded-lg border border-amber-400/45 bg-amber-50 px-3 py-2.5 text-sm text-amber-950 dark:border-amber-400/30 dark:bg-amber-950/30 dark:text-amber-100"
          aria-label="Currency conversion needs setup"
        >
          <IconWarningTriangle className="size-5 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="min-w-0 flex-1 leading-relaxed">
            Currencies without a rate stay separate. Existing rates still apply for {settlementCurrencyLabel}.
          </p>
          <Button
            type="button"
            variant="ghost"
            className="h-9 shrink-0 px-2 font-semibold text-amber-900 hover:bg-amber-100 hover:text-amber-950 dark:text-amber-100 dark:hover:bg-amber-900/60 dark:hover:text-amber-50"
            onClick={onOpenCurrencyConversion}
          >
            Set up
          </Button>
        </section>
      ) : hasCompleteCurrencyConversion && currencyConversion ? (
        <InfoCallout>
          Settling in <strong className="font-semibold">{settlementCurrencyLabel}</strong> using your group’s agreed rates.
        </InfoCallout>
      ) : null}
      {debtsByPersonPair.length > 0 ? (
        <section
          className="space-y-3"
          {...(settlements.length > 0
            ? { "aria-labelledby": "summary-pending-heading" }
            : {})}
        >
          {settlements.length > 0 ? (
            <SectionHeading id="summary-pending-heading">
              Pending
            </SectionHeading>
          ) : null}
          <div className="flex flex-col gap-3">
            {debtsByPersonPair.map((split, splitIndex) => {
              const fromPerson = getPersonById(split.fromPerson);
              const toPerson = getPersonById(split.toPerson);
              return (
                <Card
                  key={`${split.fromPerson}-${split.toPerson}`}
                  className="motion-list-enter p-4"
                  style={{ animationDelay: `${Math.min(splitIndex, 5) * 40}ms` }}
                >
                  <div className="flex flex-col gap-4">
                    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                      <ParticipantIdentity
                        person={fromPerson}
                        size="sm"
                        nameClassName="text-sm"
                      />
                      <ArrowRight
                        className="shrink-0 text-primary"
                        size={18}
                        aria-hidden
                      />
                      <ParticipantIdentity
                        person={toPerson}
                        size="sm"
                        nameClassName="text-sm"
                      />
                    </div>

                    <div>
                      {split.amounts.map((amount, amountIndex) => {
                        const settleKey = `${split.fromPerson}-${split.toPerson}-${amount.currency}`;
                        const isSettling = settlingItems.has(settleKey);
                        return (
                          <div
                            key={settleKey}
                            className={`flex w-full items-center justify-between gap-4 ${
                              amountIndex > 0
                                ? "mt-4 border-t border-border pt-4"
                                : ""
                            }`}
                          >
                            <div
                              key={`${settleKey}-${amount.amount}`}
                              className="motion-amount-change text-lg font-bold text-foreground"
                            >
                              {amount.currency} {formatCurrencyAmount(amount.amount, amount.currency)}
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="gap-1.5"
                                onClick={() =>
                                  void handleShareSettlementRequest(
                                    split.fromPerson,
                                    split.toPerson,
                                    amount.currency,
                                    amount.amount,
                                  )
                                }
                              >
                                <Share2 className="size-4" aria-hidden />
                                Share
                              </Button>
                              <Button
                                onClick={() => {
                                  setPaymentAmount(String(amount.amount));
                                  setPaymentError("");
                                  setSettlementToConfirm({
                                    requestId: crypto.randomUUID(),
                                    fromPersonId: split.fromPerson,
                                    toPersonId: split.toPerson,
                                    currency: amount.currency,
                                    displayedBalance: amount.amount,
                                  });
                                }}
                                aria-label={`Paid: mark ${getCurrencyByValue(amount.currency)?.iso ?? amount.currency} ${formatCurrencyAmount(amount.amount, amount.currency)} from ${fromPerson?.name ?? REMOVED_PARTICIPANT_LABEL} to ${toPerson?.name ?? REMOVED_PARTICIPANT_LABEL} as paid`}
                                disabled={isSettling}
                                size="sm"
                                className="gap-1.5"
                              >
                                <IconSettleCheck className="size-4" />
                                {isSettling ? "Saving…" : "Paid"}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      ) : showAllSettledState ? (
        <IllustratedState
          className="gap-4 py-6"
          illustration={
            <img
              src={`${import.meta.env.BASE_URL}illustrations/summary-settled.webp`}
              alt=""
              width={180}
              height={180}
              className="empty-state-illustration max-w-full object-contain"
              decoding="async"
              loading="lazy"
            />
          }
          title="All settled for this trip!"
          titleAs="p"
          titleClassName="text-lg"
        />
      ) : null}

      {settlements.length > 0 ? (
        <section className="space-y-3" aria-labelledby="summary-settled-heading">
          <SectionHeading id="summary-settled-heading">
            Settled
          </SectionHeading>
          <div className="flex flex-col gap-3">
            {settlementsNewestFirst.map((s, settlementIndex) => {
              const fromPerson = getPersonById(s.from_person_id);
              const toPerson = getPersonById(s.to_person_id);
              return (
                <Card
                  key={s.id}
                  className="motion-list-enter p-4 shadow-sm"
                  style={{ animationDelay: `${Math.min(settlementIndex, 5) * 40}ms` }}
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                        <ParticipantIdentity
                          person={fromPerson}
                          size="sm"
                          nameClassName="text-sm"
                        />
                        <ArrowRight
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden
                        />
                        <ParticipantIdentity
                          person={toPerson}
                          size="sm"
                          nameClassName="text-sm"
                        />
                      </div>
                      <span
                        key={`${s.id}-${s.amount}`}
                        className="motion-amount-change shrink-0 text-base font-semibold tabular-nums text-foreground"
                      >
                        {s.currency} {formatCurrencyAmount(s.amount, s.currency)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Settled on{" "}
                      <time dateTime={s.settled_at} className="tabular-nums">
                        {format(new Date(s.settled_at), "MMM d, yyyy · h:mm a")}
                      </time>
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      ) : null}

      <ConfirmBottomSheet
        open={settlementToConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setSettlementToConfirm(null);
        }}
        title="Mark as paid?"
        description={settlementToConfirm ? (
          <div className="space-y-4">
            <InfoCallout>
              {getPersonById(settlementToConfirm.fromPersonId)?.name ?? REMOVED_PARTICIPANT_LABEL} owes{" "}
              {getPersonById(settlementToConfirm.toPersonId)?.name ?? REMOVED_PARTICIPANT_LABEL}{" "}
              <strong className="font-semibold">
                {getCurrencyByValue(settlementToConfirm.currency)?.iso ?? settlementToConfirm.currency}{" "}
                {formatCurrencyAmount(settlementToConfirm.displayedBalance, settlementToConfirm.currency)}
              </strong>.
            </InfoCallout>
            <div className="space-y-2">
              <Label htmlFor="record-payment-amount">Amount paid</Label>
              <Input
                id="record-payment-amount"
                inputMode="decimal"
                value={paymentAmount}
                onChange={(event) => {
                  setPaymentAmount(event.target.value);
                  setPaymentError("");
                }}
                aria-invalid={Boolean(paymentError)}
                aria-describedby="payment-amount-hint"
              />
              <p id="payment-amount-hint" className="text-sm">
                {paymentError ? <span role="alert" className="text-destructive-action">{paymentError}</span>
                  : "Enter the amount received. Any remaining balance stays pending."}
              </p>
            </div>
          </div>
        ) : null}
        confirmLabel="Paid"
        confirmVariant="default"
        onConfirm={async () => {
          if (!settlementToConfirm) return;
          const digits = getCurrencyFractionDigits(settlementToConfirm.currency);
          const units = amountInMinorUnits(paymentAmount, digits);
          const amount = (units ?? 0) / 10 ** digits;
          if (amount <= 0 || amount > settlementToConfirm.displayedBalance) {
            setPaymentError("Enter a valid amount greater than zero and no more than the balance.");
            throw new Error("Invalid payment amount");
          }
          await handleIndividualSettle({ ...settlementToConfirm, amount });
        }}
      />
    </div>
  );
}
