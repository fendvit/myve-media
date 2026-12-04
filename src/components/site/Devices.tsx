import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The device frames every MYVE page uses: one frame colour for all of them (`--device`, follows
 * the theme; Vít, 2026-12-04: white browser + black phones in one row read as „divný“), the
 * phone's island the only fixed dark part, a soft floor shadow under each so nothing floats.
 */

/** A phone as it looks in the hand: frame, rounded screen, the island. Screen ratio 640 × 1385. */
export const PhoneFrame = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn("relative", className)}>
    <div className="relative rounded-[13%/6%] bg-[var(--device)] p-[3.2%] shadow-[0_40px_60px_-30px_rgb(0_0_0/0.45)]">
      <div className="relative overflow-hidden rounded-[10.5%/4.9%] bg-white aspect-[640/1385]">
        {children}
        <span aria-hidden className="absolute left-1/2 top-[1.4%] h-[2.9%] w-[30%] -translate-x-1/2 rounded-full bg-[#0d0b10]" />
      </div>
    </div>
  </div>
);

/** A browser window: real bar (traffic lights + address), a 16:9 screen. */
export const BrowserFrame = ({ children, address, className }: { children: ReactNode; address: string; className?: string }) => (
  <div className={cn("relative overflow-hidden rounded-[12px] bg-[var(--device)] p-px shadow-[0_40px_60px_-34px_rgb(0_0_0/0.45)]", className)}>
    <div aria-hidden className="flex h-[26px] items-center gap-1.5 px-3">
      <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
      <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
      <span className="mx-auto -translate-x-6 max-w-[50%] truncate rounded-md bg-[var(--device-bar)] px-3 py-0.5 text-[10px] text-muted-foreground">{address}</span>
    </div>
    <div className="relative aspect-video overflow-hidden rounded-b-[11px] bg-white">{children}</div>
  </div>
);
