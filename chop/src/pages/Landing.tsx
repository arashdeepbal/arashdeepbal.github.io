import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { toast } from "@/lib/app-toast";
import { createEvent, joinTrip, generateEventCode } from "@/services/database";
import { LandingHeartIcon } from "@/components/icons/landing-heart-icon";
import { LandingPlusIcon } from "@/components/icons/landing-plus-icon";
import {
  forgetRecentTrip,
  readRecentTrips,
  type RecentTrip,
} from "@/lib/recent-trips";
import { readTripCode, readTripInvite } from "@/lib/share-trip";
import { usesTripInvites } from "@/lib/trip-access-mode";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { waitForMotion } from "@/lib/motion";

const HERO = `${import.meta.env.BASE_URL}illustrations/landing-hero.webp`;
const HERO_ALT = "German Shepherd puppy holding a large banknote";
export default function Landing() {
  const { hash, search } = useLocation();
  const invite = usesTripInvites ? readTripInvite(hash) : null;
  const [entryMode, setEntryMode] = useState<"create" | "join">(() =>
    invite || new URLSearchParams(search).has("join") ? "join" : "create"
  );
  const [tripName, setTripName] = useState("");
  const [accessCode, setAccessCode] = useState(invite ?? "");
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [recentTrips, setRecentTrips] = useState<RecentTrip[]>(readRecentTrips);
  const [removingRecentTripId, setRemovingRecentTripId] = useState<string | null>(
    null,
  );
  const navigate = useNavigate();

  const removeRecentTrip = async (tripId: string) => {
    setRemovingRecentTripId(tripId);
    await waitForMotion(200);
    forgetRecentTrip(tripId);
    setRecentTrips(readRecentTrips());
    setRemovingRecentTripId(null);
  };

  const handleCreateTrip = async () => {
    if (isCreating) return;
    if (!tripName.trim()) {
      toast.error("Please enter a trip name", { id: "trip-create" });
      return;
    }
    setIsCreating(true);
    try {
      let eventCode = "";
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateEventCode();
        try {
          await createEvent(candidate, tripName.trim());
          eventCode = candidate;
          break;
        } catch (error) {
          const code =
            typeof error === "object" && error !== null && "code" in error
              ? String(error.code)
              : "";
          if (code !== "23505" || attempt === 4) throw error;
        }
      }
      if (!eventCode) throw new Error("Could not generate a unique trip code");
      toast.success("Trip created", { id: "trip-create" });
      navigate(`/bill/${eventCode}`);
    } catch (error) {
      console.error("Error creating trip:", error);
      toast.error("Failed to create trip. Please try again.", {
        id: "trip-create",
      });
    } finally {
      setIsCreating(false);
    }
  };
  const handleJoinTrip = async () => {
    if (isJoining) return;
    const code = usesTripInvites
      ? readTripInvite(accessCode)
      : readTripCode(accessCode, `${window.location.origin}${import.meta.env.BASE_URL}`);
    if (!code) {
      toast.error(usesTripInvites
        ? "Paste a trip invitation link or access code."
        : "Paste a trip link or enter its six-digit code.", { id: "trip-join" });
      return;
    }

    setIsJoining(true);
    try {
      const id = await joinTrip(code);
      if (id) {
        navigate(`/bill/${encodeURIComponent(id)}`, { replace: Boolean(invite) });
      } else {
        toast.error(usesTripInvites
          ? "Invitation unavailable. Ask someone on the trip for a fresh link."
          : "Trip not found. Check the link or code and try again.", { id: "trip-join" });
      }
    } catch (error) {
      console.error("Error checking trip:", error);
      toast.error("Failed to join trip. Please try again.", { id: "trip-join" });
    } finally {
      setIsJoining(false);
    }
  };
  return (
    <div className="min-h-screen bg-card">
      <main className="app-page">
        <header className="space-y-3 text-center">
          <div className="flex w-full justify-center">
            <img
              src={HERO}
              alt={HERO_ALT}
              width={256}
              height={256}
              className="empty-state-illustration mx-auto block"
              decoding="async"
            />
          </div>
          <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
            Chop Chop!
          </h1>
          <p className="text-sm text-muted-foreground">
            Split bills easily with friends.
          </p>
        </header>

        <div className="mt-8 w-full space-y-6">
          {recentTrips.length > 0 ? (
            <section aria-labelledby="recent-trips-heading">
              <Card className="overflow-hidden">
                <CardHeader className="p-4 pb-3">
                  <CardTitle
                    as="h2"
                    id="recent-trips-heading"
                    className="text-left text-xl font-semibold tracking-tight text-foreground"
                  >
                    Recent trips on this device
                  </CardTitle>
                  {recentTrips.length === 5 ? (
                    <CardDescription>
                      Only the 5 most recently opened trips are shown.
                    </CardDescription>
                  ) : null}
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  <ul className="m-0 list-none space-y-2 p-0">
                    {recentTrips.map((trip, index) => (
                      <li
                        key={trip.id}
                        className="motion-list-enter motion-removable flex items-center gap-2 rounded-lg border border-border bg-muted/35 p-2 transition-colors hover:bg-muted/55"
                        data-removing={removingRecentTripId === trip.id ? "true" : "false"}
                        style={{ animationDelay: `${Math.min(index, 5) * 40}ms` }}
                      >
                        <button
                          type="button"
                          className="motion-press min-h-12 min-w-0 flex-1 rounded-md px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                          onClick={() => navigate(`/bill/${trip.id}`)}
                        >
                          <span className="block truncate font-semibold text-foreground">
                            {trip.name}
                          </span>
                          <span className="mt-0.5 block text-sm tabular-nums text-muted-foreground">
                            Open trip
                          </span>
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="shrink-0 text-destructive-action hover:bg-destructive/10 hover:text-destructive-action"
                          onClick={() => void removeRecentTrip(trip.id)}
                          aria-label={`Remove ${trip.name} from recent trips`}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </section>
          ) : null}

          <Card aria-label="Create or join a trip" className="overflow-hidden">
            <ToggleGroup
              type="single"
              aria-label="Trip entry"
              value={entryMode}
              onValueChange={(value) => {
                if (value === "create" || value === "join") setEntryMode(value);
              }}
              className="mx-4 mt-4 grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
            >
              <ToggleGroupItem value="create" className="min-h-11 min-w-0 px-2 text-sm font-semibold data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm">Create a trip</ToggleGroupItem>
              <ToggleGroupItem value="join" className="min-h-11 min-w-0 px-2 text-sm font-semibold data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-sm">Join a trip</ToggleGroupItem>
            </ToggleGroup>

            {entryMode === "create" ? (
              <section aria-label="Create a new trip">
                <CardContent className="space-y-4 p-4">
                  <div className="space-y-2">
                    <Label htmlFor="landing-trip-name">Trip name</Label>
                    <Input
                      id="landing-trip-name"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g., Weekend in Chiang Mai"
                      maxLength={120}
                      value={tripName}
                      onChange={(e) => setTripName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          handleCreateTrip();
                        }
                      }}
                    />
                  </div>
                  <Button
                    type="button"
                    onClick={handleCreateTrip}
                    className="w-full gap-2 text-base font-medium"
                    size="lg"
                    disabled={isCreating}
                  >
                    {!isCreating && (
                      <LandingPlusIcon className="!size-5 shrink-0 text-primary-foreground" />
                    )}
                    {isCreating ? "Creating…" : "Create trip"}
                  </Button>
                </CardContent>
              </section>
            ) : (
              <section aria-label="Join an existing trip">
                <CardContent className="space-y-4 p-4">
                  <div className="space-y-2">
                    <Label htmlFor="landing-access-code">Access code</Label>
                    <Input
                      id="landing-access-code"
                      type="text"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="Paste link or access code"
                      aria-describedby="landing-access-code-hint"
                      value={accessCode}
                      onChange={(event) => setAccessCode(event.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          handleJoinTrip();
                        }
                      }}
                    />
                    <p id="landing-access-code-hint" className="text-xs text-muted-foreground">
                      {usesTripInvites
                        ? "Ask someone on the trip to send you an invite link or access code."
                        : "Ask someone on the trip for its link or six-digit code."}
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={handleJoinTrip}
                    variant="secondary"
                    className="w-full gap-2 text-base font-medium"
                    size="lg"
                    disabled={isJoining}
                  >
                    {!isJoining && (
                      <LandingHeartIcon className="!size-5 shrink-0 text-primary" />
                    )}
                    {isJoining ? "Joining…" : "Join trip"}
                  </Button>
                </CardContent>
              </section>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
