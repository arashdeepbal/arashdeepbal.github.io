import { Archive } from "lucide-react";
import { FormBottomSheet } from "@/components/bottom-sheet-layout";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InfoCallout } from "@/components/ui/info-callout";
import { getCurrencyByValue } from "@/lib/currencies";
import { formatCurrencyAmount } from "@/lib/format-amount";
import type { ParticipantActivity } from "@/lib/participant-activity";

interface ParticipantRemovalSheetProps {
  name: string;
  activity: ParticipantActivity;
  archiving: boolean;
  onClose: () => void;
  onArchive?: () => void;
  onReview?: () => void;
}

export function ParticipantRemovalSheet({
  name,
  activity,
  archiving,
  onClose,
  onArchive,
  onReview,
}: ParticipantRemovalSheetProps) {
  const { billCount, paymentCount, owes, owed } = activity;
  const entries = [
    billCount > 0 ? `${billCount} ${billCount === 1 ? "bill" : "bills"}` : null,
    paymentCount > 0 ? `${paymentCount} ${paymentCount === 1 ? "payment" : "payments"}` : null,
  ].filter(Boolean).join(" and ");
  const linkedEntries = `Linked to ${entries}`;
  const deletionNote = "Edit or remove these entries before deleting this participant.";
  const balances = [
    { label: "Owes", amounts: owes },
    { label: "Is owed", amounts: owed },
  ].filter(({ amounts }) => amounts.length > 0);

  return (
    <FormBottomSheet
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={`Delete ${name}?`}
      description={`${linkedEntries}. ${deletionNote}`}
      submitting={archiving}
      bodyClassName="space-y-5"
      actions={
        <>
          {onReview && (
            <Button type="button" variant="outline" className="flex-1" onClick={onReview} disabled={archiving}>
              Review to delete
            </Button>
          )}
          {onArchive && (
            <Button type="button" className="flex-1 gap-2" onClick={onArchive} disabled={archiving}>
              <Archive className="size-4" aria-hidden />
              {archiving ? "Archiving…" : "Archive"}
            </Button>
          )}
          {!onReview && !onArchive && (
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Close</Button>
          )}
        </>
      }
    >
      <InfoCallout>
        <strong className="block font-semibold">{linkedEntries}</strong>
        <span className="mt-1 block leading-relaxed text-muted-foreground">{deletionNote}</span>
      </InfoCallout>

      <Card variant="subtle" className="divide-y divide-border rounded-xl">
        <h3 className="px-4 py-3 text-sm font-semibold">Outstanding balance</h3>
        {balances.length > 0 ? (
          <dl className="divide-y divide-border">
            {balances.map(({ label, amounts }) => (
              <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-3">
                <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
                <dd className="min-w-0 space-y-1 text-right font-semibold tabular-nums">
                  {amounts.map(([currency, amount]) => (
                    <p key={currency} className="break-words">
                      <span className="text-sm font-medium text-muted-foreground">
                        {getCurrencyByValue(currency)?.iso ?? currency}
                      </span>{" "}
                      {formatCurrencyAmount(amount, currency)}
                    </p>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="px-4 py-3 text-sm text-muted-foreground">No payments due.</p>
        )}
      </Card>

      {onArchive && (
        <p className="text-sm leading-relaxed text-muted-foreground">
          Archiving keeps past entries and hides this person from new bills.
        </p>
      )}
    </FormBottomSheet>
  );
}
