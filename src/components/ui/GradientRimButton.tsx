import * as React from "react";
import { cn } from "@/lib/utils";

type Variant = "filled" | "outline";

interface GradientRimButtonProps extends React.HTMLAttributes<HTMLElement> {
  as?: "a" | "button" | "link";
  href?: string;
  to?: string;
  target?: string;
  rel?: string;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  variant?: Variant;
  size?: "md" | "lg";
  /** On the ink surface (white button / white outline). */
  onInk?: boolean;
  /** Kept for old call sites; the rehaul has no spinning rim. */
  rimSpeedSec?: number;
  innerClassName?: string;
  children: React.ReactNode;
  /** Render a custom element (e.g. a router <Link>) with the button's classes. */
  renderInner?: (innerProps: { className: string; children: React.ReactNode }) => React.ReactNode;
}

/**
 * The site's button (rehaul 2026-12-04). The name stays so every page keeps working;
 * the look is in src/site.css (.btn): ink fill or a quiet outline, 10 px radius,
 * no glow, no colour change on hover — only a small lift and the arrow moving.
 */
const GradientRimButton = React.forwardRef<HTMLElement, GradientRimButtonProps>(
  (
    { as = "button", variant = "filled", size = "lg", onInk, rimSpeedSec: _r, className, innerClassName, children, renderInner, style: _style, ...rest },
    ref,
  ) => {
    const cls = cn(
      "btn",
      size === "lg" ? "btn--lg" : "btn--md",
      variant === "filled" ? "btn--filled" : "btn--outline",
      onInk && "btn--on-ink",
      className,
      innerClassName,
    );
    if (renderInner) return <>{renderInner({ className: cls, children })}</>;
    if (as === "a")
      return (
        <a ref={ref as React.Ref<HTMLAnchorElement>} className={cls} {...(rest as React.AnchorHTMLAttributes<HTMLAnchorElement>)}>
          {children}
        </a>
      );
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        className={cls}
        {...(rest as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        {children}
      </button>
    );
  },
);
GradientRimButton.displayName = "GradientRimButton";

export default GradientRimButton;
