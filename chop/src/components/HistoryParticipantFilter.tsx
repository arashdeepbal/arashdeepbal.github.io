import { useId, useState } from "react";
import { FormBottomSheet } from "@/components/bottom-sheet-layout";
import { ParticipantIdentity } from "@/components/ParticipantIdentity";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { Person } from "@/types";

interface HistoryParticipantFilterProps {
  people: Person[];
  selectedPeople: Person[];
  onApply: (ids: string[]) => void;
}

export function HistoryParticipantFilter({ people, selectedPeople, onApply }: HistoryParticipantFilterProps) {
  const [open, setOpen] = useState(false);
  const [draftIds, setDraftIds] = useState<string[]>([]);
  const id = useId();
  const selectedCount = selectedPeople.length;
  const label = selectedCount === 1 ? selectedPeople[0].name : "Participants";
  const accessibleLabel = selectedCount === 1
    ? `Participants, ${label} selected`
    : selectedCount > 1 ? `Participants (${selectedCount})` : label;

  const openFilter = () => {
    setDraftIds(selectedPeople.map((person) => person.id));
    setOpen(true);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className={cn(
          "min-w-0 max-w-full shrink-0 gap-1.5 px-3 text-foreground",
          selectedCount > 0 && "border-primary bg-primary/5 text-primary hover:bg-primary/10",
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={accessibleLabel}
        onClick={openFilter}
        disabled={people.length === 0}
      >
        {selectedCount > 1 && (
          <span aria-hidden className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary/10 px-0.5 text-xs tabular-nums">
            {selectedCount}
          </span>
        )}
        <span className="max-w-40 truncate">{label}</span>
      </Button>

      <FormBottomSheet
        open={open}
        onOpenChange={setOpen}
        title="Filter by participants"
        description="Choose who to include in the history filter."
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => setDraftIds([])}
              disabled={draftIds.length === 0}
            >
              Clear
            </Button>
            <Button
              type="button"
              className="flex-1"
              onClick={() => {
                onApply(people.filter((person) => draftIds.includes(person.id)).map((person) => person.id));
                setOpen(false);
              }}
            >
              Apply
            </Button>
          </>
        }
      >
        <ul role="list" className="m-0 list-none divide-y divide-border overflow-hidden rounded-lg border border-border bg-card p-0">
          {people.map((person) => {
            const checked = draftIds.includes(person.id);
            const checkboxId = `${id}-${person.id}`;
            return (
              <li key={person.id}>
                <label
                  htmlFor={checkboxId}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/40",
                    checked && "bg-primary/5",
                  )}
                >
                  <ParticipantIdentity person={person} size="md" className="flex-1" />
                  {person.archived && <span className="shrink-0 text-xs text-muted-foreground">Archived</span>}
                  <Checkbox
                    id={checkboxId}
                    aria-label={person.name}
                    checked={checked}
                    onCheckedChange={(next) => {
                      setDraftIds((current) => next === true
                        ? [...current, person.id]
                        : current.filter((value) => value !== person.id));
                    }}
                  />
                </label>
              </li>
            );
          })}
        </ul>
      </FormBottomSheet>
    </>
  );
}
