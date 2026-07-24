import type { ReactNode } from "react";
import { IconBack } from "@/components/icons/app-icons";
import { IconModalClose } from "@/components/icons/modal-close-icon";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Fixed bottom bar: matches participant sheet / trip edit actions. */
const FORM_SUBPAGE_BOTTOM_ACTION_BAR =
  "border-t border-border bg-background/95 pt-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 pb-[calc(0.75rem+var(--safe-area-bottom))]";

export interface FormSubpageHeaderProps {
  title: string;
  /** Dismiss / navigate back (used for both layouts). */
  onBack: () => void;
  backDisabled?: boolean;
  /**
   * Extra classes on the title row container (`default`: the `<header>`;
   * `title-close`: the inner `max-w-app` block above the full-bleed divider).
   */
  className?: string;
  /** Use `h2` when nested inside a dialog/sheet so the page can keep a single `h1`. */
  titleElement?: "h1" | "h2";
  /**
   * `default`: Back control above title (full-page flows).
   * `compact-back`: sticky, icon-only back control beside the title.
   * `title-close`: title and close icon on one row (bottom sheets / modals).
   */
  variant?: "default" | "compact-back" | "title-close";
  /**
   * When `variant` is `title-close`, render the full-bleed hairline under the title row.
   * Set `false` for compact confirm sheets (title → description with no rule).
   * @default true
   */
  showTitleDivider?: boolean;
  /** Shown above the title row (e.g. illustration). Only used with `title-close`. */
  leadingVisual?: ReactNode;
  /** When `variant` is `title-close`, show the top-end close control. @default true */
  showCloseButton?: boolean;
  /** Hide the visual title from assistive technology when the dialog already has a SheetTitle. */
  titleAriaHidden?: boolean;
}

export function FormSubpageHeader({
  title,
  onBack,
  backDisabled = false,
  className,
  titleElement = "h1",
  variant = "default",
  showTitleDivider = true,
  leadingVisual,
  showCloseButton = true,
  titleAriaHidden = false,
}: FormSubpageHeaderProps) {
  const Heading = titleElement;

  if (variant === "title-close") {
    return (
      <header className="w-full shrink-0">
        <div
          className={cn(
            "mx-auto w-full max-w-app px-4 pt-4",
            showTitleDivider ? "pb-4" : "pb-3",
            className
          )}
        >
          {leadingVisual ? (
            <div className="mb-5 flex justify-start" aria-hidden>
              {leadingVisual}
            </div>
          ) : null}
          <div
            className={cn(
              "flex items-center gap-3",
              showCloseButton ? "justify-between" : "justify-start"
            )}
          >
            <Heading
              className="min-w-0 flex-1 text-lg font-semibold leading-6 text-foreground"
              aria-hidden={titleAriaHidden || undefined}
            >
              {title}
            </Heading>
            {showCloseButton ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-10 w-10 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={onBack}
                disabled={backDisabled}
                aria-label="Close"
              >
                <IconModalClose className="size-6" />
              </Button>
            ) : null}
          </div>
        </div>
        {showTitleDivider ? (
          <div className="h-px w-full shrink-0 bg-border" aria-hidden />
        ) : null}
      </header>
    );
  }

  if (variant === "compact-back") {
    return (
      <header
        className={cn(
          "sticky top-0 z-40 -mx-4 -mt-8 mb-6 flex w-[calc(100%+2rem)] items-center gap-1 border-b border-border bg-card/92 px-4 pb-2.5 pt-[calc(0.5rem+var(--safe-area-top))] backdrop-blur supports-[backdrop-filter]:bg-card/80",
          className,
        )}
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="-ml-2 h-10 w-10 shrink-0 text-muted-foreground hover:bg-muted hover:text-foreground"
          onClick={onBack}
          disabled={backDisabled}
          aria-label="Back"
        >
          <IconBack className="h-5 w-5" aria-hidden />
        </Button>
        <Heading
          className="min-w-0 truncate text-xl font-semibold leading-7 tracking-tight text-foreground"
          aria-hidden={titleAriaHidden || undefined}
        >
          {title}
        </Heading>
      </header>
    );
  }

  return (
    <header
      className={cn("shrink-0 border-b border-border pb-4 pt-4", className)}
    >
      <Button
        type="button"
        variant="ghost"
        className="mb-2 -ml-2 h-10 gap-1 px-2 text-muted-foreground"
        onClick={onBack}
        disabled={backDisabled}
      >
        <IconBack className="h-5 w-5 shrink-0" aria-hidden />
        Back
      </Button>
      <Heading
        className="text-2xl font-semibold tracking-tight text-foreground"
        aria-hidden={titleAriaHidden || undefined}
      >
        {title}
      </Heading>
    </header>
  );
}

export function FormSubpageBottomBar({
  children,
  className,
  /** Full-page flows: pin to viewport. Sheets keep default `false`. */
  fixed = false,
}: {
  children: ReactNode;
  className?: string;
  fixed?: boolean;
}) {
  return (
    <div
      className={cn(
        FORM_SUBPAGE_BOTTOM_ACTION_BAR,
        "shrink-0",
        fixed && "fixed bottom-0 left-0 right-0 z-40",
        className
      )}
    >
      <div className="mx-auto flex w-full max-w-app gap-3 px-4">{children}</div>
    </div>
  );
}
