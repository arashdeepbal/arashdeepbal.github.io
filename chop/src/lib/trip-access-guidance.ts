import { usesTripInvites } from "@/lib/trip-access-mode";

export const TRIP_ACCESS_GUIDANCE = usesTripInvites ? [
  "No email or password is required.",
  "Join with an invite link or access code. Your access is saved on this browser.",
  "Keep your invite link for another device or if you clear your browser data.",
  "An invitation lets someone view and edit the trip. Share it with people you trust.",
] : [
  "No email or password is required.",
  "Open the trip with its link or six-digit code.",
  "Save the link to open the trip on another device.",
  "Anyone with the link or code can view and edit the trip.",
];
