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
