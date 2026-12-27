import { useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { IconBin, IconPlus } from "@/components/icons/app-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createParticipantDraft } from "@/lib/participant-draft";
import type { Person } from "@/types";

interface ParticipantOnboardingFormProps {
  onContinue: (people: Person[]) => Promise<void>;
}

export function ParticipantOnboardingForm({ onContinue }: ParticipantOnboardingFormProps) {
  const [people, setPeople] = useState<Person[]>(() => [createParticipantDraft()]);
  const [saving, setSaving] = useState(false);
  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const addPersonButton = useRef<HTMLButtonElement>(null);

  const namedPeople = people
    .map((person) => ({ ...person, name: person.name.trim() }))
    .filter((person) => person.name.length > 0);
  const usedNames = new Set<string>();
  const duplicateIds = new Set<string>();
  for (const person of namedPeople) {
    const normalizedName = person.name.toLowerCase();
    if (usedNames.has(normalizedName)) duplicateIds.add(person.id);
    usedNames.add(normalizedName);
  }

  const canContinue = namedPeople.length > 0 && duplicateIds.size === 0;

  const addPerson = () => {
    const person = createParticipantDraft();
    // Focus in the tap or key event so mobile browsers can open the keyboard.
    flushSync(() => setPeople((current) => [...current, person]));
    inputRefs.current.get(person.id)?.focus();
  };

  const removePerson = (id: string, fromKeyboard: boolean) => {
    const remaining = people.filter((person) => person.id !== id);
    setPeople(remaining.length > 0 ? remaining : [createParticipantDraft()]);
    addPersonButton.current?.focus({ preventScroll: !fromKeyboard });
  };

  const handleContinue = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canContinue || saving) return;
    setSaving(true);
    try {
      await onContinue(namedPeople);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={handleContinue}>
      <div className="space-y-4">
        {people.map((person, index) => {
          const inputId = `onboarding-name-${person.id}`;
          const duplicate = duplicateIds.has(person.id);

          return (
            <div key={person.id} className="motion-list-enter flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Label className="sr-only" htmlFor={inputId}>Participant {index + 1} name</Label>
                <Input
                  ref={(element) => {
                    if (element) inputRefs.current.set(person.id, element);
                    else inputRefs.current.delete(person.id);
                  }}
                  id={inputId}
                  value={person.name}
                  onChange={(event) => {
                    const name = event.target.value;
                    setPeople((current) => current.map((entry) => entry.id === person.id ? { ...entry, name } : entry));
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    const next = people[index + 1];
                    if (next) inputRefs.current.get(next.id)?.focus();
                    else if (person.name.trim()) addPerson();
                  }}
                  placeholder="Name"
                  autoComplete="off"
                  autoCapitalize="words"
                  enterKeyHint="next"
                  disabled={saving}
                  aria-invalid={duplicate || undefined}
                  aria-describedby={duplicate ? `${inputId}-error` : undefined}
                  className="bg-card aria-invalid:border-destructive-action"
                />
                {duplicate && (
                  <p id={`${inputId}-error`} className="mt-1.5 text-sm text-destructive-action">
                    This name is already used. Add a nickname to tell them apart.
                  </p>
                )}
              </div>
              {(people.length > 1 || person.name.length > 0) && (
                <Button
                  type="button"
                  variant="deleteOutline"
                  size="icon"
                  className="size-12 shrink-0 rounded-lg [&_svg]:size-5"
                  aria-label={`Remove ${person.name.trim() || `participant ${index + 1}`}`}
                  onClick={(event) => removePerson(person.id, event.detail === 0)}
                  disabled={saving}
                >
                  <IconBin aria-hidden />
                </Button>
              )}
            </div>
          );
        })}
      </div>

      <div className="grid gap-4">
        <Button
          ref={addPersonButton}
          type="button"
          variant="secondary"
          className="h-12 w-full gap-2"
          onClick={addPerson}
          disabled={saving}
        >
          <IconPlus className="size-5 shrink-0" aria-hidden />
          Add another person
        </Button>
        <div className="h-px bg-border" aria-hidden="true" />
        <Button type="submit" className="h-12 w-full text-base" disabled={!canContinue || saving}>
          {saving ? "Saving participants…" : "Continue"}
        </Button>
      </div>
    </form>
  );
}
