export async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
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
