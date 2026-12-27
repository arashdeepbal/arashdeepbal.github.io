export async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
}

export function getTripCodeUrl(code: string, baseUrl: string) {
  return new URL(`bill/${encodeURIComponent(code)}`, baseUrl).toString();
}

export function isTripCode(code: string) {
  return /^\d{6}$/.test(code);
}

export function isTripId(id: string) {
  // Some trips predate six-digit IDs and can still be opened by link.
  return /^[a-z0-9_-]+$/i.test(id);
}

export function readTripCode(value: string, baseUrl: string) {
  const text = value.trim();
  if (isTripCode(text)) return text;
  try {
    const base = new URL("bill/", baseUrl);
    const url = new URL(text, baseUrl);
    const isHostedTrip = url.origin === "https://arashbal.com" ||
      url.origin === "https://arashdeepbal.github.io";
    if ((!isHostedTrip && url.origin !== base.origin) || !url.pathname.startsWith(base.pathname)) return null;
    const id = decodeURIComponent(url.pathname.slice(base.pathname.length).replace(/\/$/, ""));
    return isTripId(id) ? id : null;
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
