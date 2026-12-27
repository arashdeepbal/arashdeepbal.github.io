import { useEffect, useId, useState } from "react";
import { ArchiveRestore, ChevronDown } from "lucide-react";
import { IconBin, IconEdit, IconPlus } from "@/components/icons/app-icons";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { InfoCallout } from "@/components/ui/info-callout";
import { ConfirmBottomSheet } from "@/components/ConfirmBottomSheet";
import { ParticipantRemovalSheet } from "@/components/ParticipantRemovalSheet";
import { Person } from "@/types";
import { toast } from "@/lib/app-toast";
import { cn } from "@/lib/utils";
import { createAvatarSeedForChosenEmoji, PARTICIPANT_ANIMAL_EMOJIS } from "@/lib/participant-avatar";
import { ParticipantIdentity } from "@/components/ParticipantIdentity";
import { Card } from "@/components/ui/card";
import { waitForMotion } from "@/lib/motion";
import type { ParticipantActivity } from "@/lib/participant-activity";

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
  onSetArchived?: (id: string, archived: boolean) => Promise<void>;
  getParticipantActivity?: (id: string) => ParticipantActivity;
  onReviewParticipantEntries?: (id: string) => void;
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
  onSetArchived,
  getParticipantActivity,
  onReviewParticipantEntries,
  onEditPerson,
  emptyStateText,
  showStatusFilter = false,
}: {
  people: Person[];
  onRemovePerson: (id: string) => void | Promise<void>;
  onSetArchived?: (id: string, archived: boolean) => Promise<void>;
  getParticipantActivity?: (id: string) => ParticipantActivity;
  onReviewParticipantEntries?: (id: string) => void;
  onEditPerson?: (person: Person) => void;
  emptyStateText: string;
  showStatusFilter?: boolean;
}) {
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [removingPersonId, setRemovingPersonId] = useState<string | null>(null);
  const [archivingPersonId, setArchivingPersonId] = useState<string | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<"active" | "archived">("active");
  const statusGroupId = useId();
  const activePeople = people.filter((person) => !person.archived);
  const archivedPeople = people.filter((person) => person.archived);
  const hasArchivedPeople = archivedPeople.length > 0;
  const showingArchived = showStatusFilter && hasArchivedPeople && selectedStatus === "archived";
  const visiblePeople = showingArchived ? archivedPeople : activePeople;
  const deleteTarget = activePeople.find((person) => person.id === deleteTargetId);
  const activity = deleteTarget && getParticipantActivity?.(deleteTarget.id);

  useEffect(() => {
    if (!hasArchivedPeople) setSelectedStatus("active");
  }, [hasArchivedPeople]);

  const removePersonWithMotion = async (person: Person) => {
    setRemovingPersonId(person.id);
    try {
      await waitForMotion(200);
      await Promise.resolve(onRemovePerson(person.id));
    } finally {
      setRemovingPersonId(null);
    }
  };

  const changeArchiveStatus = async (person: Person) => {
    if (!onSetArchived || archivingPersonId) return;
    const archived = !person.archived;
    setArchivingPersonId(person.id);
    try {
      await onSetArchived(person.id, archived);
      if (archived) setDeleteTargetId(null);
    } catch {
      toast.error(archived ? "Couldn’t archive the participant" : "Couldn’t restore the participant");
    } finally {
      setArchivingPersonId(null);
    }
  };

  const renderPerson = (person: Person, index: number) => {
    const changing = archivingPersonId === person.id;

    return (
      <Card
        key={person.id}
        className="motion-list-enter motion-removable flex flex-wrap items-center justify-between gap-3 p-4"
        data-removing={removingPersonId === person.id ? "true" : "false"}
        style={{ animationDelay: `${Math.min(index, 5) * 40}ms` }}
      >
        <ParticipantIdentity person={person} size="md" className="gap-3" />
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          {onEditPerson && (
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
          )}
          {!person.archived && (
            <Button
              type="button"
              onClick={() => setDeleteTargetId(person.id)}
              variant="deleteOutline"
              size="sm"
              className="gap-1.5"
              aria-label={`Delete ${person.name}`}
            >
              <IconBin className="size-5" aria-hidden />
              Delete
            </Button>
          )}
          {onSetArchived && person.archived && (
            <Button
              type="button"
              onClick={() => void changeArchiveStatus(person)}
              variant="outline"
              size="sm"
              className="gap-1.5"
              aria-label={`Restore ${person.name}`}
              aria-busy={changing}
              disabled={archivingPersonId !== null}
            >
              <ArchiveRestore className="size-4" aria-hidden />
              Restore
            </Button>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-3">
      {showStatusFilter && hasArchivedPeople && (
        <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 rounded-lg border-0 bg-muted p-1">
          <legend className="sr-only">Participant status</legend>
          {([
            { value: "active", label: "Active", count: activePeople.length },
            { value: "archived", label: "Archived", count: archivedPeople.length },
          ] as const).map(({ value, label, count }) => (
            <label key={value} className="relative min-w-0 cursor-pointer">
              <input
                type="radio"
                name={statusGroupId}
                value={value}
                checked={selectedStatus === value}
                onChange={() => setSelectedStatus(value)}
                className="peer sr-only"
              />
              <span className="flex min-h-11 items-center justify-center rounded-md px-2 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground peer-checked:bg-card peer-checked:text-primary peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-ring">
                <span className="whitespace-nowrap tabular-nums">
                  {label} ({count})
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {!showStatusFilter && (
        <h2 className="text-base font-semibold text-foreground">
          People ({people.length})
        </h2>
      )}
      {showingArchived && (
        <InfoCallout>Archived participants stay in your trip history.</InfoCallout>
      )}
      <div className="grid grid-cols-1 gap-3">
        {visiblePeople.map(renderPerson)}
        {visiblePeople.length === 0 && (showStatusFilter || people.length === 0) && (
          <div className="col-span-full py-10 text-center text-muted-foreground">
            {people.length === 0 ? emptyStateText : "No active participants."}
          </div>
        )}
      </div>

      {!showStatusFilter && hasArchivedPeople && (
        <details className="group rounded-lg border border-border bg-card open:bg-muted">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span>Archived ({archivedPeople.length})</span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="grid grid-cols-1 gap-3 border-t border-border p-3">
            {archivedPeople.map(renderPerson)}
          </div>
        </details>
      )}

      {deleteTarget && (
        activity && (activity.billCount > 0 || activity.paymentCount > 0) ? (
          <ParticipantRemovalSheet
            name={deleteTarget.name}
            activity={activity}
            archiving={archivingPersonId === deleteTarget.id}
            onClose={() => setDeleteTargetId(null)}
            onArchive={onSetArchived ? () => void changeArchiveStatus(deleteTarget) : undefined}
            onReview={onReviewParticipantEntries ? () => {
              setDeleteTargetId(null);
              onReviewParticipantEntries(deleteTarget.id);
            } : undefined}
          />
        ) : (
          <ConfirmBottomSheet
            open
            onOpenChange={(open) => { if (!open) setDeleteTargetId(null); }}
            visual="delete"
            title={`Delete ${deleteTarget.name}?`}
            description="This person has no linked bills or payments."
            confirmLabel="Delete"
            onConfirm={() => removePersonWithMotion(deleteTarget)}
          />
        )
      )}
    </div>
  );
}

export default function ParticipantsManager({
  people,
  onAddPerson,
  onRemovePerson,
  onSetArchived,
  getParticipantActivity,
  onReviewParticipantEntries,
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
        onSetArchived={onSetArchived}
        getParticipantActivity={getParticipantActivity}
        onReviewParticipantEntries={onReviewParticipantEntries}
        onEditPerson={onEditPerson}
        emptyStateText={emptyStateText}
        showStatusFilter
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
        />
      ) : null}
    </div>
  );
}
