import type { ReactNode } from "react";
import { Info } from "lucide-react";

export function InfoCallout({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-border/60 bg-muted px-3 py-2.5 text-sm leading-snug text-foreground">
      <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
      <p className="min-w-0 break-words">{children}</p>
    </div>
  );
}
