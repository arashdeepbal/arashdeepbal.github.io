import { useState } from "react";
import { Archive, ArchiveRestore } from "lucide-react";
import { usesTripInvites } from "@/lib/trip-access-mode";
import { IconBin, IconEdit, IconPlus } from "@/components/icons/app-icons";
import { Input } from "@/components/ui/input";
import { InfoCallout } from "@/components/ui/info-callout";
import { Button } from "@/components/ui/button";
import { ConfirmBottomSheet } from "@/components/ConfirmBottomSheet";
import { Person } from "@/types";
import { toast } from "@/lib/app-toast";
import { cn } from "@/lib/utils";
import { createAvatarSeedForChosenEmoji, PARTICIPANT_ANIMAL_EMOJIS } from "@/lib/participant-avatar";
import { ParticipantIdentity } from "@/components/ParticipantIdentity";
import { Card } from "@/components/ui/card";
import { waitForMotion } from "@/lib/motion";

export function EmojiPickerSection({
  value,
  onChange,
  title = "Choose an emoji for this person",
}: {
  value: number;
  onChange: (index: number) => void;
  title?: string;
}) {
  return (
    <fieldset className="m-0 min-w-0 space-y-3 border-0 p-0">
      <legend className="block w-full text-base font-semibold leading-snug text-foreground">
        {title}
      </legend>
      <div className="grid grid-cols-5 gap-2">
        {PARTICIPANT_ANIMAL_EMOJIS.map((emoji, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onChange(i)}
            className={cn(
              "motion-press flex aspect-square w-full min-h-0 min-w-0 items-center justify-center rounded-md border p-0 text-4xl leading-none transition-[color,background-color,border-color,transform] sm:text-5xl",
              value === i
                ? "border-primary bg-primary/5"
                : "border-transparent bg-muted/50 hover:bg-muted"
            )}
            aria-pressed={value === i}
            aria-label={`${emoji} avatar`}
          >
            {emoji}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

type ParticipantsMode = "onboarding" | "list";

interface ParticipantsManagerProps {
  people: Person[];
  onAddPerson: (person: Person) => void;
  onRemovePerson: (id: string) => void | Promise<void>;
  onRestorePerson?: (id: string) => void | Promise<void>;
  participantIdsWithActivity?: ReadonlySet<string>;
  /** Opens participant edit sheet (parent controls sheet). */
  onEditPerson?: (person: Person) => void;
  /** When false, do not show a success toast on each add (e.g. onboarding before saving) */
  notifyOnAdd?: boolean;
  /** Replaces the empty-state line when the list is empty */
  emptyStateText?: string;
  /** Shadcn button variant for the Add action (e.g. secondary on onboarding) */
  addButtonVariant?: "default" | "secondary";
  /**
   * - `onboarding`: name field + add button + list (first-run flow)
   * - `list`: roster only
   */
  mode?: ParticipantsMode;
}

function ParticipantRoster({
  people,
  onRemovePerson,
  onRestorePerson,
  participantIdsWithActivity,
  onEditPerson,
  emptyStateText,
  showListHeading = true,
}: {
  people: Person[];
  onRemovePerson: (id: string) => void | Promise<void>;
  onRestorePerson?: (id: string) => void | Promise<void>;
  participantIdsWithActivity?: ReadonlySet<string>;
  onEditPerson?: (person: Person) => void;
  emptyStateText: string;
  showListHeading?: boolean;
}) {
  const [deleteTarget, setDeleteTarget] = useState<Person | null>(null);
  const [removingPersonId, setRemovingPersonId] = useState<string | null>(null);
  const archiveTarget = deleteTarget != null && participantIdsWithActivity?.has(deleteTarget.id);
  const sortedPeople = [...people].sort((a, b) => Number(Boolean(a.archived)) - Number(Boolean(b.archived)));

  const removePersonWithMotion = async (person: Person) => {
    setRemovingPersonId(person.id);
    try {
      await waitForMotion(200);
      await Promise.resolve(onRemovePerson(person.id));
    } finally {
      setRemovingPersonId(null);
    }
  };

  return (
    <div className="space-y-2">
      {showListHeading ? (
        <h2 className="text-base font-semibold text-foreground">
          People ({people.length})
        </h2>
      ) : null}
      <div className="grid grid-cols-1 gap-3">
        {sortedPeople.map((person, index) => (
          <Card
            key={person.id}
            className="motion-list-enter motion-removable flex flex-wrap items-center justify-between gap-3 p-4"
            data-removing={removingPersonId === person.id ? "true" : "false"}
            style={{ animationDelay: `${Math.min(index, 5) * 40}ms` }}
          >
            <ParticipantIdentity person={person} size="md" className="gap-3" />
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {onEditPerson ? (
                <Button
                  type="button"
                  onClick={() => onEditPerson(person)}
                  variant="secondary"
                  size="sm"
                  className="gap-1.5"
                >
                  <IconEdit className="h-5 w-5 shrink-0" />
                  Edit
                </Button>
              ) : null}
              {person.archived ? onRestorePerson && (
                <Button
                  type="button"
                  onClick={() => void Promise.resolve(onRestorePerson(person.id)).catch(() => undefined)}
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  aria-label={`Restore ${person.name}`}
                >
                  <ArchiveRestore className="size-4" aria-hidden />
                  Restore
                </Button>
              ) : (usesTripInvites || !participantIdsWithActivity?.has(person.id)) && (
              <Button
                type="button"
                onClick={() => setDeleteTarget(person)}
                variant={participantIdsWithActivity?.has(person.id) ? "outline" : "deleteOutline"}
                size="sm"
                className="gap-1.5"
                aria-label={`${participantIdsWithActivity?.has(person.id) ? "Archive" : "Delete"} ${person.name}`}
              >
                {participantIdsWithActivity?.has(person.id) ? (
                  <><Archive className="size-4" aria-hidden />Archive</>
                ) : (
                  <><IconBin className="size-5" aria-hidden />Delete</>
                )}
              </Button>
              )}
            </div>
            {person.archived && (
              <div className="min-w-0 basis-full">
                <InfoCallout>
                  <strong className="font-semibold">Archived.</strong> Hidden from new bills. Past activity stays.
                </InfoCallout>
              </div>
            )}
          </Card>
        ))}
        {people.length === 0 && (
          <div className="col-span-full py-10 text-center text-muted-foreground">
            {emptyStateText}
          </div>
        )}
      </div>

      <ConfirmBottomSheet
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        visual={archiveTarget ? "default" : "delete"}
        confirmVariant={archiveTarget ? "default" : "destructive"}
        title={archiveTarget ? `Archive ${deleteTarget?.name}?` : `Delete ${deleteTarget?.name}?`}
        description={archiveTarget
          ? "They’ll stay in existing bills and payments. Restore them from Participants to include them in new bills."
          : "This person has no bill or payment activity. Deleting them removes them from the participant list."}
        confirmLabel={archiveTarget ? "Archive" : "Delete"}
        onConfirm={async () => {
          if (deleteTarget) {
            await removePersonWithMotion(deleteTarget);
          }
        }}
      />
    </div>
  );
}

export default function ParticipantsManager({
  people,
  onAddPerson,
  onRemovePerson,
  onRestorePerson,
  participantIdsWithActivity,
  onEditPerson,
  notifyOnAdd = true,
  emptyStateText = "No participants added yet. Add someone to get started!",
  addButtonVariant = "default",
  mode = "onboarding",
}: ParticipantsManagerProps) {
  const [newPersonName, setNewPersonName] = useState("");
  const [selectedEmojiIndex, setSelectedEmojiIndex] = useState(0);

  const handleAddPerson = () => {
    if (!newPersonName.trim()) {
      toast.error("Please enter a name");
      return;
    }
    if (people.some((p) => p.name.toLowerCase() === newPersonName.trim().toLowerCase())) {
      toast.error("This person already exists");
      return;
    }
    onAddPerson({
      id: crypto.randomUUID(),
      name: newPersonName.trim(),
      avatarSeed: createAvatarSeedForChosenEmoji(selectedEmojiIndex),
    });
    setNewPersonName("");
    setSelectedEmojiIndex(0);
    if (notifyOnAdd) {
      toast.success("Person added!");
    }
  };

  if (mode === "list") {
    return (
      <ParticipantRoster
        people={people}
        onRemovePerson={onRemovePerson}
        onRestorePerson={onRestorePerson}
        participantIdsWithActivity={participantIdsWithActivity}
        onEditPerson={onEditPerson}
        emptyStateText={emptyStateText}
        showListHeading={false}
      />
    );
  }

  // onboarding: form + list
  return (
    <div className="space-y-6">
      <div className="flex w-full min-w-0 flex-col gap-6">
        <Input
          value={newPersonName}
          onChange={(e) => setNewPersonName(e.target.value)}
          placeholder="Enter name"
          className="min-w-0 w-full"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              handleAddPerson();
            }
          }}
        />
        <EmojiPickerSection
          value={selectedEmojiIndex}
          onChange={setSelectedEmojiIndex}
        />
        <Button
          type="button"
          variant={addButtonVariant}
          onClick={handleAddPerson}
          className="h-12 min-h-12 w-full gap-2 text-base font-medium"
        >
          <IconPlus className="h-5 w-5 shrink-0" />
          Add
        </Button>
      </div>

      {people.length > 0 ? (
        <ParticipantRoster
          people={people}
          onRemovePerson={onRemovePerson}
          onEditPerson={onEditPerson}
          emptyStateText={emptyStateText}
          showListHeading
        />
      ) : null}
    </div>
  );
}
