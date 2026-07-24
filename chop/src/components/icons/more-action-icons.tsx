import { cn } from "@/lib/utils";
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** User-supplied warning mark, made theme-aware with currentColor. */
export function IconWarningTriangle({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("shrink-0", className)} aria-hidden {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11.0262 2.27738C11.8907 1.74533 12.9927 2.00293 13.5618 2.84257L13.6471 2.97995L22.733 18.9924C22.9081 19.2994 23 19.6501 23 20.0069C23 21.0571 22.2188 21.9184 21.2289 21.9945L21.0862 22H2.91441C2.57183 22 2.235 21.9043 1.94027 21.723C1.07575 21.1909 0.760483 20.0617 1.1922 19.1367L1.2666 18.9924L10.3525 2.97995C10.5161 2.68995 10.7486 2.44879 11.0262 2.27738ZM12 16C11.1716 16 10.5 16.6716 10.5 17.5C10.5 18.3284 11.1716 19 12 19C12.8284 19 13.5 18.3284 13.5 17.5C13.5 16.6716 12.8284 16 12 16ZM12.963 8L11.0014 8.00127C10.7565 8.01876 10.5655 8.20973 10.5399 8.4454L10.5383 8.53562L10.9668 14.5356C10.9834 14.7682 11.1573 14.9542 11.38 14.9927L11.4656 15H12.5344C12.7676 15 12.9655 14.8398 13.0198 14.6205L13.0332 14.5356L13.463 8.5V8.5C13.463 8.22386 13.2392 8 12.963 8Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** User-supplied left/right conversion mark, made theme-aware with currentColor. */
export function IconCurrencyConversion({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("shrink-0", className)} aria-hidden {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M7.63329 12L7.70729 12.006C7.87429 12.032 7.99929 12.146 7.99929 12.283V14.9999H20.9993V18.9999H7.99929V21.7159L7.99329 21.7699C7.98529 21.8049 7.96729 21.8389 7.94329 21.8689L7.89929 21.9119L7.83429 21.9539C7.69529 22.0239 7.50728 22.0149 7.38128 21.9219L1.20126 17.3899C0.922262 17.1629 0.935262 16.8049 1.22826 16.5899L7.38128 12.077L7.45528 12.035C7.50928 12.013 7.57128 12 7.63329 12ZM16.367 2C16.461 2 16.551 2.028 16.618 2.077L22.7721 6.58998C23.0384 6.78543 23.0734 7.09907 22.8679 7.32502L22.7856 7.3996V7.3996L16.618 11.922C16.471 12.03 16.24 12.025 16.101 11.912L16.056 11.869C16.019 11.823 16 11.771 16 11.716V8.99997H3V4.99999H16V2.283C16 2.146 16.125 2.032 16.293 2.006L16.367 2Z"
        fill="currentColor"
      />
    </svg>
  );
}

/** User-supplied share mark, made theme-aware with currentColor. */
export function IconShare({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("shrink-0", className)} aria-hidden {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M17 2C18.6569 2 20 3.34315 20 5C20 6.65685 18.6569 8 17 8C16.2606 8 15.5836 7.73248 15.0607 7.28896L7.94747 11.4381C7.98195 11.6201 8 11.808 8 12C8 12.1924 7.98189 12.3806 7.94728 12.5629L15.0607 16.711C15.5836 16.2675 16.2606 16 17 16C18.6569 16 20 17.3431 20 19C20 20.6569 18.6569 22 17 22C15.3431 22 14 20.6569 14 19C14 18.808 14.018 18.6201 14.0525 18.4381L6.93934 14.289C6.41638 14.7325 5.73943 15 5 15C3.34315 15 2 13.6569 2 12C2 10.3431 3.34315 9 5 9C5.73943 9 6.41638 9.26752 6.93934 9.71104L14.0525 5.5619C14.018 5.37988 14 5.19205 14 5C14 3.34315 15.3431 2 17 2Z" fill="currentColor" />
    </svg>
  );
}

/** User-supplied lightbulb mark, made theme-aware with currentColor. */
export function IconLightbulb({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("shrink-0", className)} aria-hidden {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M15.5 20C15.5 21.1046 14.6046 22 13.5 22H10.5C9.39543 22 8.5 21.1046 8.5 20H15.5ZM15.5 17V19H8.5V17H15.5ZM12 1C16.4183 1 20 4.58172 20 9C20 12.0125 18.3349 14.6361 15.8749 16.0006H8.1251C5.66508 14.6361 4 12.0125 4 9C4 4.58172 7.58172 1 12 1ZM14.5 8L12.8944 8.80279C12.3877 9.05616 11.8002 9.0815 11.2773 8.8788L11.1056 8.80279L9.5 8V13H14.5V8Z" fill="currentColor" />
    </svg>
  );
}

/** User-supplied dropdown chevron, intentionally smaller than the action icon. */
export function IconThinDropdown({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className={cn("shrink-0", className)} aria-hidden {...props}>
      <path fillRule="evenodd" clipRule="evenodd" d="M1.07757 5.07709C1.38131 4.77334 1.8612 4.75309 2.18842 5.01634L2.25608 5.07709L8.00016 10.8217L13.7442 5.07709C14.048 4.77334 14.5279 4.75309 14.8551 5.01634L14.9228 5.07709C15.2265 5.38083 15.2467 5.86071 14.9835 6.18793L14.9228 6.2556L8.58942 12.5889C8.28568 12.8927 7.8058 12.9129 7.47857 12.6497L7.41091 12.5889L1.07757 6.2556C0.752137 5.93016 0.752137 5.40252 1.07757 5.07709Z" fill="currentColor" />
    </svg>
  );
}

/** User-supplied up/down mark, made theme-aware with currentColor. */
export function IconThickUpDown({ className, ...props }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("shrink-0", className)} aria-hidden {...props}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M18.9999 3.00001V15.9999H21.7169L21.7709 16.0069C21.8059 16.0139 21.8389 16.0319 21.8699 16.0559L21.9119 16.0999L21.9539 16.1659C22.0239 16.3049 22.0149 16.4929 21.9219 16.6179L17.3909 22.7989C17.1639 23.0778 16.8059 23.0648 16.5909 22.7709L12.078 16.6179L12.036 16.5439C12.013 16.4899 12 16.4289 12 16.3669L12.006 16.2929C12.032 16.1249 12.146 15.9999 12.284 15.9999H14.9999V3.00001H18.9999ZM7.39097 1.20162L11.922 7.38157C12.03 7.52857 12.025 7.75957 11.912 7.89957L11.87 7.94357C11.823 7.98057 11.771 7.99957 11.717 7.99957H8.99997V20.9995H4.99999V7.99957H2.284C2.146 7.99957 2.032 7.87457 2.006 7.70657L2 7.63257C2 7.53857 2.028 7.44857 2.078 7.38157L6.59098 1.22862C6.80598 0.934624 7.16398 0.922624 7.39097 1.20162Z"
        fill="currentColor"
      />
    </svg>
  );
}
