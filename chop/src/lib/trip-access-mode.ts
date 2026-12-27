// Only deployments with the membership API should opt in to invite-based access.
export const usesTripInvites = import.meta.env.VITE_CHOP_TRIP_ACCESS === "invite";
