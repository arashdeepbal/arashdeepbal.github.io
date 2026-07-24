import { Pause, Play } from "lucide-react";
import { useState } from "react";
import type { Person } from "@/types";
import { getParticipantAnimalEmoji } from "@/lib/participant-avatar";

interface TripActivityTickerProps {
  people: Person[];
  expenseCount: number;
  pendingPaymentCount: number;
  onShowParticipants: () => void;
  onShowHistory: () => void;
  onShowSummary: () => void;
}

type TickerItem = {
  id: string;
  label: string;
  onClick: () => void;
  emoji?: string;
};

function getTripMessage({
  expenseCount,
  pendingPaymentCount,
  onShowHistory,
  onShowSummary,
}: Pick<
  TripActivityTickerProps,
  "expenseCount" | "pendingPaymentCount" | "onShowHistory" | "onShowSummary"
>): TickerItem | null {
  if (expenseCount === 0) return null;

  if (expenseCount === 1) {
    return { id: "first-expense", label: "First expense added", emoji: "✨", onClick: onShowHistory };
  }

  if (expenseCount >= 10) {
    return { id: "growing-tab", label: "The tab is growing.", emoji: "🍜", onClick: onShowHistory };
  }

  if (pendingPaymentCount > 0 && expenseCount % 3 === 0) {
    return { id: "math", label: "The math is mathing.", emoji: "🧮", onClick: onShowSummary };
  }

  if (pendingPaymentCount > 0) {
    return { id: "settle-up", label: "Ready to settle up?", emoji: "💸", onClick: onShowSummary };
  }

  return { id: "fund", label: "Trip fund under control.", emoji: "🏕️", onClick: onShowSummary };
}

/** A quiet, looping summary of the trip that stays useful even on narrow screens. */
export function TripActivityTicker({
  people,
  expenseCount,
  pendingPaymentCount,
  onShowParticipants,
  onShowHistory,
  onShowSummary,
}: TripActivityTickerProps) {
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [interactionPaused, setInteractionPaused] = useState(false);
  const isPaused = manuallyPaused || interactionPaused;
  const tripMessage = getTripMessage({
    expenseCount,
    pendingPaymentCount,
    onShowHistory,
    onShowSummary,
  });

  const items: TickerItem[] = [
    ...people.map((person) => ({
      id: `person-${person.id}`,
      label: person.name,
      emoji: getParticipantAnimalEmoji(person.avatarSeed),
      onClick: onShowParticipants,
    })),
    ...(expenseCount > 0
      ? [{
          id: "expenses",
          label: `${expenseCount} ${expenseCount === 1 ? "expense" : "expenses"}`,
          emoji: "🧾",
          onClick: onShowHistory,
        }]
      : []),
    pendingPaymentCount > 0
      ? {
          id: "pending-payments",
          label: `${pendingPaymentCount} ${pendingPaymentCount === 1 ? "payment" : "payments"} left`,
          emoji: "💸",
          onClick: onShowSummary,
        }
      : {
          id: "all-settled",
          label: expenseCount > 0 ? "All settled!" : "No expense added",
          emoji: expenseCount > 0 ? "🎉" : "🧾",
          onClick: onShowSummary,
        },
    ...(tripMessage ? [tripMessage] : []),
  ];

  if (items.length === 0) return null;

  return (
    <section className="trip-activity-ticker" aria-label="Trip activity">
      <div
        className="trip-activity-ticker-track"
        data-paused={isPaused || undefined}
        onMouseEnter={() => setInteractionPaused(true)}
        onMouseLeave={() => setInteractionPaused(false)}
        onFocusCapture={() => setInteractionPaused(true)}
        onBlurCapture={() => setInteractionPaused(false)}
      >
        {Array.from({ length: 8 }, (_, sequenceIndex) => (
          <div
            key={sequenceIndex}
            className="trip-activity-ticker-sequence"
            aria-hidden={sequenceIndex !== 0}
          >
            {items.map((item) => (
              <button
                key={`${sequenceIndex}-${item.id}`}
                type="button"
                tabIndex={sequenceIndex === 0 ? 0 : -1}
                onClick={item.onClick}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border/25 bg-muted/60 px-3 text-sm font-medium text-muted-foreground shadow-[0_1px_2px_hsl(var(--foreground)/0.04)] transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {item.emoji ? <span aria-hidden>{item.emoji}</span> : null}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </div>

      <button
        type="button"
        className="trip-activity-ticker-pause"
        onClick={() => setManuallyPaused((current) => !current)}
        aria-label={manuallyPaused ? "Resume activity ticker" : "Pause activity ticker"}
        aria-pressed={manuallyPaused}
      >
        {manuallyPaused ? <Play aria-hidden /> : <Pause aria-hidden />}
      </button>
    </section>
  );
}
