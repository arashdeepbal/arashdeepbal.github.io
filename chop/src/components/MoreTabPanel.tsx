import { IconCopy, IconEdit, IconSignOut } from "@/components/icons/app-icons";
import { useMemo, useState } from "react";
import {
  IconCurrencyConversion,
  IconLightbulb,
  IconShare,
  IconThinDropdown,
} from "@/components/icons/more-action-icons";
import { SelectionBottomSheet } from "@/components/bottom-sheet-layout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/section-heading";
import { toast } from "@/lib/app-toast";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { copyText, getTripAccessUrl, hasShareableTripCode, shareTrip } from "@/lib/share-trip";
import { usesTripInvites } from "@/lib/trip-access-mode";
import { FeedbackIcon } from "@/components/FeedbackIcon";
import { useTransientFeedback } from "@/hooks/use-transient-feedback";
import { THEME_MODES, type ThemeMode } from "@/lib/theme";
import { useThemeMode } from "@/hooks/use-theme-mode";
import { TripActivityTicker } from "@/components/TripActivityTicker";
import { calculateDebtGroups } from "@/lib/calculate-debt-groups";
import type { BillItem, Person } from "@/types";
import type { IndividualSettlement } from "@/services/database";
import {
  getTripCurrencies,
  type CurrencyConversionSettings,
} from "@/lib/currency-conversion";
import { getCurrencyByValue } from "@/lib/currencies";

const moreMenuListItemClass = cn(
  "-mx-3 h-auto min-h-14 w-[calc(100%+1.5rem)] justify-start gap-3 rounded-lg border-0 shadow-none",
  "bg-transparent px-3 py-5 text-left text-base font-normal",
  "transition-colors hover:bg-muted/50 active:bg-muted/60",
  "focus-visible:bg-muted/40"
);

const accessCards = [
  {
    title: "No sign-up needed",
    description: "No email or password required.",
    illustration: "access-no-sign-up.webp",
  },
  {
    title: "Join by link or code",
    description: usesTripInvites
      ? "Use a link or code. Your browser remembers your access."
      : "Open the trip link or enter its six-digit code.",
    illustration: "access-join-invite.webp",
  },
  {
    title: "Keep the trip link",
    description: "Save the link to open the trip on another device.",
    illustration: "access-keep-link.webp",
  },
  {
    title: "Share with care",
    description: "Anyone with the link or code can view and edit the trip.",
    illustration: "access-share-trusted.webp",
  },
] as const;

interface MoreTabPanelProps {
  inviteCode: string;
  tripName: string;
  people: Person[];
  billItems: BillItem[];
  settlements: IndividualSettlement[];
  currencyConversion: CurrencyConversionSettings | null;
  onEditTrip: () => void;
  onExitTrip: () => void;
  onShowParticipants: () => void;
  onShowHistory: () => void;
  onShowSummary: () => void;
  onOpenCurrencyConversion: () => void;
}

export default function MoreTabPanel({
  inviteCode,
  tripName,
  people,
  billItems,
  settlements,
  currencyConversion,
  onEditTrip,
  onExitTrip,
  onShowParticipants,
  onShowHistory,
  onShowSummary,
  onOpenCurrencyConversion,
}: MoreTabPanelProps) {
  const { mode, setMode } = useThemeMode();
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const copyFeedback = useTransientFeedback();
  const shareFeedback = useTransientFeedback();
  const tripCurrencies = useMemo(
    () => getTripCurrencies(billItems, settlements),
    [billItems, settlements],
  );
  const pendingPaymentCount = useMemo(
    () =>
      calculateDebtGroups({
        billItems,
        people,
        settlements,
        currencyConversion,
      }).reduce(
        (count, group) => count + group.amounts.length,
        0,
      ),
    [billItems, currencyConversion, people, settlements],
  );
  const keepCurrenciesLabel =
    tripCurrencies.length === 2 ? "Keep both currencies" : "Keep all currencies";
  const tripUrl = getTripAccessUrl(inviteCode, `${window.location.origin}${import.meta.env.BASE_URL}`);

  const copyAccessCode = async () => {
    try {
      await copyText(inviteCode);
      copyFeedback.trigger();
      toast.success("Access code copied", { id: "more-copy-access-code" });
    } catch {
      toast.error("Couldn’t copy the access code", { id: "more-copy-access-code" });
    }
  };

  const handleShareTrip = async () => {
    try {
      const result = await shareTrip({ tripName, tripUrl });
      if (result !== "cancelled") shareFeedback.trigger();
      if (result === "copied") {
        toast.success("Sharing isn’t available, so the trip URL was copied", {
          id: "more-share-trip",
        });
      }
    } catch {
      toast.error("Couldn’t share this trip", { id: "more-share-trip" });
    }
  };

  const chooseMode = (nextMode: ThemeMode) => {
    setMode(nextMode);
    setModeSheetOpen(false);
  };

  return (
    <div className="space-y-8 pt-2">
      <Card variant="subtle" className="bg-muted/30 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1 text-left">
            <p className="text-sm text-muted-foreground">Name of trip</p>
            <p className="mt-1.5 break-words text-lg font-semibold leading-snug text-foreground">
              {tripName.trim() ? tripName : "Trip"}
            </p>
          </div>
          <div className="shrink-0">
            <Button
              type="button"
              variant="outline"
              className="gap-2 font-medium"
              onClick={onEditTrip}
            >
              <IconEdit className="h-4 w-4" />
              Edit
            </Button>
          </div>
        </div>
      </Card>

      <TripActivityTicker
        people={people}
        expenseCount={billItems.length}
        pendingPaymentCount={pendingPaymentCount}
        onShowParticipants={onShowParticipants}
        onShowHistory={onShowHistory}
        onShowSummary={onShowSummary}
      />

      <section className="space-y-2" aria-labelledby="more-actions-heading">
        <SectionHeading id="more-actions-heading">
          Actions
        </SectionHeading>
        <ul className="m-0 flex w-full list-none flex-col divide-y divide-border p-0">
          <li>
            <Button
              type="button"
              variant="ghost"
              className={moreMenuListItemClass}
              onClick={() => void handleShareTrip()}
            >
              <FeedbackIcon active={shareFeedback.active}>
                <IconShare className="h-5 w-5 text-foreground" />
              </FeedbackIcon>
              <span className="text-foreground">Share trip</span>
            </Button>
          </li>
          {tripCurrencies.length > 1 ? (
            <li>
              <Button
                type="button"
                variant="ghost"
                className={cn(moreMenuListItemClass, "justify-between gap-4")}
                onClick={onOpenCurrencyConversion}
              >
                <span className="flex min-w-0 flex-1 items-center gap-3">
                  <IconCurrencyConversion className="h-5 w-5 text-foreground" />
                  <span className="text-foreground">Currency conversion</span>
                </span>
                <span className="shrink-0 text-base font-normal text-muted-foreground">
                  {currencyConversion
                    ? getCurrencyByValue(currencyConversion.baseCurrency)?.iso ?? currencyConversion.baseCurrency
                    : keepCurrenciesLabel}
                </span>
              </Button>
            </li>
          ) : null}
          {hasShareableTripCode(inviteCode) && <li>
            <Button
              type="button"
              variant="ghost"
              className={cn(moreMenuListItemClass, "justify-between gap-4")}
              onClick={() => void copyAccessCode()}
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <FeedbackIcon active={copyFeedback.active}>
                  <IconCopy className="h-5 w-5 text-foreground" />
                </FeedbackIcon>
                <span className="text-foreground">Copy access code</span>
              </span>
            </Button>
          </li>}
          <li>
            <Button
              type="button"
              variant="ghost"
              className={cn(moreMenuListItemClass, "justify-between gap-4")}
              onClick={() => setModeSheetOpen(true)}
              aria-expanded={modeSheetOpen}
              aria-haspopup="dialog"
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className="flex size-5 shrink-0 items-center justify-center" aria-hidden>
                  <IconLightbulb className="!h-6 !w-6 text-foreground" />
                </span>
                <span className="text-foreground">Mode</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                <span className="text-base font-normal capitalize">{mode}</span>
                <IconThinDropdown className="h-3 w-3" />
              </span>
            </Button>
          </li>
          <li>
            <Button
              type="button"
              variant="ghost"
              className={cn(
                moreMenuListItemClass,
                "text-destructive-action hover:bg-destructive/10 hover:text-destructive-action active:bg-destructive/15 active:text-destructive-action",
              )}
              onClick={onExitTrip}
            >
              <IconSignOut className="h-5 w-5 shrink-0" aria-hidden />
              <span>Exit trip</span>
            </Button>
          </li>
        </ul>
      </section>

      <SelectionBottomSheet
        open={modeSheetOpen}
        onOpenChange={setModeSheetOpen}
        title="Choose mode"
        description="Choose how Chop looks on this device."
      >
        <div role="radiogroup" aria-label="Color mode">
          {THEME_MODES.map((themeMode) => {
            const selected = mode === themeMode;
            return (
              <button
                key={themeMode}
                type="button"
                role="radio"
                aria-checked={selected}
                className={cn(
                  "motion-press flex min-h-14 w-full items-center justify-between gap-4 border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/50",
                  selected && "bg-primary/5",
                )}
                onClick={() => chooseMode(themeMode)}
              >
                <span className="text-base font-medium capitalize text-foreground">{themeMode}</span>
                {selected ? <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden /> : null}
              </button>
            );
          })}
        </div>
      </SelectionBottomSheet>

      <section className="space-y-3" aria-labelledby="more-access-sharing-heading">
        <SectionHeading id="more-access-sharing-heading">
          Access and sharing
        </SectionHeading>
        <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
          {accessCards.map(({ title, description, illustration }) => (
            <Card key={illustration} asChild variant="subtle" className="min-w-0 rounded-2xl bg-muted/30 p-3 sm:p-4">
              <li>
                <img
                  src={`${import.meta.env.BASE_URL}illustrations/${illustration}`}
                  alt=""
                  width={72}
                  height={72}
                  className="mb-2 size-16 object-contain sm:size-[4.5rem]"
                  decoding="async"
                />
                <h3 className="text-base font-semibold leading-snug text-foreground">{title}</h3>
                <p className="mt-1 text-sm leading-snug text-muted-foreground">{description}</p>
              </li>
            </Card>
          ))}
        </ul>
      </section>
    </div>
  );
}
