import type { ComponentProps, CSSProperties, ReactNode, Ref } from "react";
import {
  FormSubpageBottomBar,
  FormSubpageHeader,
  type FormSubpageHeaderProps,
} from "@/components/form-subpage-layout";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useVisualViewport } from "@/hooks/use-visual-viewport";

type SheetContentProps = ComponentProps<typeof SheetContent>;

interface BottomSheetFrameProps
  extends Omit<
    SheetContentProps,
    "children" | "hideClose" | "onEscapeKeyDown" | "onPointerDownOutside" | "side"
  > {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  dismissDisabled?: boolean;
  hideClose?: boolean;
}

/** Shared modal behavior and accessible metadata for every bottom sheet. */
export function BottomSheetFrame({
  open,
  onOpenChange,
  title,
  description,
  children,
  dismissDisabled = false,
  hideClose = true,
  className,
  ...contentProps
}: BottomSheetFrameProps) {
  const requestOpenChange = (next: boolean) => {
    if (!next && dismissDisabled) return;
    onOpenChange(next);
  };

  return (
    <Sheet open={open} onOpenChange={requestOpenChange}>
      <SheetContent
        side="bottom"
        hideClose={hideClose}
        className={cn(
          "flex flex-col gap-0 rounded-t-2xl border-border p-0",
          className
        )}
        onPointerDownOutside={(event) => {
          if (dismissDisabled) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (dismissDisabled) event.preventDefault();
        }}
        {...contentProps}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">{description}</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  );
}

interface FormBottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  actions: ReactNode;
  submitting?: boolean;
  fitVisualViewport?: boolean;
  contentClassName?: string;
  bodyClassName?: string;
  headerProps?: Omit<
    FormSubpageHeaderProps,
    | "backDisabled"
    | "onBack"
    | "title"
    | "titleAriaHidden"
    | "titleElement"
    | "variant"
  >;
}

/** Standard header, scroll region, and safe-area action bar for form sheets. */
export function FormBottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  submitting = false,
  fitVisualViewport = false,
  contentClassName,
  bodyClassName,
  headerProps,
}: FormBottomSheetProps) {
  const viewportStyle = useBottomSheetViewport(open && fitVisualViewport);

  return (
    <BottomSheetFrame
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      dismissDisabled={submitting}
      style={viewportStyle}
      className={cn(
        "max-h-[min(96dvh,900px,var(--bottom-sheet-viewport-height,100dvh))]",
        fitVisualViewport && "bottom-[var(--bottom-sheet-viewport-bottom,0px)]",
        contentClassName
      )}
    >
      <FormSubpageHeader
        variant="title-close"
        title={title}
        onBack={() => onOpenChange(false)}
        backDisabled={submitting}
        titleElement="h2"
        titleAriaHidden
        {...headerProps}
      />

      <div className="mx-auto flex min-h-0 w-full min-w-0 max-w-app flex-1 flex-col">
        <div
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-6",
            bodyClassName
          )}
        >
          {children}
        </div>
      </div>

      <FormSubpageBottomBar className="[&>div>button]:h-12 [&>div>button]:min-h-12 [&>div>button]:text-base">
        {actions}
      </FormSubpageBottomBar>
    </BottomSheetFrame>
  );
}

interface SelectionBottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: ReactNode;
  headerContent?: ReactNode;
  contentClassName?: string;
  headerClassName?: string;
  maxHeightClassName?: string;
  fitVisualViewport?: boolean;
  scrollRegionRef?: Ref<HTMLDivElement>;
}

function useBottomSheetViewport(enabled: boolean) {
  const viewport = useVisualViewport(enabled);
  return viewport && {
    "--bottom-sheet-viewport-height": `calc(${viewport.height}px - var(--safe-area-top))`,
    "--bottom-sheet-viewport-bottom": `${viewport.bottom}px`,
  } as CSSProperties;
}

/** Compact list picker with a consistent header, scroll region, and safe area. */
export function SelectionBottomSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  headerContent,
  contentClassName,
  headerClassName,
  maxHeightClassName = "max-h-[min(94dvh,800px,var(--bottom-sheet-viewport-height,100dvh))]",
  fitVisualViewport = false,
  scrollRegionRef,
}: SelectionBottomSheetProps) {
  const viewportStyle = useBottomSheetViewport(open && fitVisualViewport);

  return (
    <BottomSheetFrame
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      hideClose
      style={viewportStyle}
      className={cn(
        fitVisualViewport
          ? [
              "h-[calc(min(94dvh,800px,var(--bottom-sheet-viewport-height,100dvh))+var(--bottom-sheet-viewport-bottom,0px))]",
              "[--bottom-sheet-list-inset:max(var(--safe-area-bottom),var(--bottom-sheet-viewport-bottom,0px))]",
            ]
          : [maxHeightClassName, "pb-[var(--safe-area-bottom)]"],
        contentClassName
      )}
    >
      <div className={fitVisualViewport ? "flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain" : "contents"}>
        <FormSubpageHeader
          variant="title-close"
          title={title}
          onBack={() => onOpenChange(false)}
          titleElement="h2"
          titleAriaHidden
          className={headerClassName}
        />
        {headerContent ? (
          <div className={cn("w-full shrink-0 px-4 pt-4", !fitVisualViewport && "pb-4")}>
            {headerContent}
          </div>
        ) : null}
        <div
          ref={scrollRegionRef}
          className={cn(
            "flex-1 overflow-y-auto",
            // Scroll through the covered area so the last row can reach the keyboard edge.
            fitVisualViewport
              ? "min-h-[calc(5rem+var(--bottom-sheet-list-inset))] pb-[var(--bottom-sheet-list-inset)] scroll-pb-[var(--bottom-sheet-list-inset)]"
              : "min-h-0 overscroll-contain"
          )}
        >
          {children}
        </div>
      </div>
    </BottomSheetFrame>
  );
}
