import { usesTripInvites } from "@/lib/trip-access-mode";

export async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

export function getTripInviteUrl(inviteCode: string, baseUrl: string) {
  const url = new URL(baseUrl);
  url.hash = new URLSearchParams({ invite: inviteCode }).toString();
  return url.toString();
}

export function readTripInvite(value: string) {
  const text = value.trim();
  const fragment = text.includes("#") ? text.slice(text.indexOf("#") + 1) : null;
  const code = fragment ? new URLSearchParams(fragment).get("invite") : text;
  return code && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(code) ? code.toLowerCase() : null;
}

export function getTripCodeUrl(code: string, baseUrl: string) {
  return new URL(`bill/${encodeURIComponent(code)}`, baseUrl).toString();
}

export function getTripAccessUrl(code: string, baseUrl: string) {
  return usesTripInvites ? getTripInviteUrl(code, baseUrl) : getTripCodeUrl(code, baseUrl);
}

export function hasShareableTripCode(code: string) {
  return usesTripInvites ? readTripInvite(code) !== null : /^\d{6}$/.test(code);
}

export function readTripCode(value: string, baseUrl: string) {
  const text = value.trim();
  if (/^\d{6}$/.test(text)) return text;
  try {
    const base = new URL("bill/", baseUrl);
    const url = new URL(text, baseUrl);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
    const id = decodeURIComponent(url.pathname.slice(base.pathname.length).replace(/\/$/, ""));
    // Some trips predate six-digit IDs and can still be opened by link.
    return /^[a-z0-9_-]+$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function shareTrip({
  tripName,
  tripUrl,
}: {
  tripName: string;
  tripUrl: string;
}): Promise<"shared" | "copied" | "cancelled"> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: `${tripName || "Trip"} · Chop Chop!`,
        text: `Open our ${tripName || "trip"} bill on Chop Chop!`,
        url: tripUrl,
      });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
    }
  }

  await copyText(tripUrl);
  return "copied";
}

export function getSettlementRequestMessage({
  fromPersonName,
  toPersonName,
  formattedAmount,
  tripName,
}: {
  fromPersonName: string;
  toPersonName: string;
  formattedAmount: string;
  tripName: string;
}) {
  const tripLabel = tripName.trim()
    ? `“${tripName.trim()}”`
    : "this trip";
  return `Hi ${fromPersonName} — please send ${toPersonName} ${formattedAmount} for ${tripLabel}. You can find the trip’s bills in ChopChop!`;
}

export async function shareSettlementRequest({
  message,
}: {
  message: string;
}): Promise<"shared" | "copied" | "cancelled"> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        text: message,
      });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
    }
  }

  await copyText(message);
  return "copied";
}
