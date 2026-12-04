import { cn } from "@/lib/utils";

/**
 * The MYVE ribbon: the folded band of the logo's M, unfolded and flowing through the page.
 * Up to three bands at three depths (far = widest and most blurred, near = a sharp thin line).
 * Static layers moved only by transform (see .ribbon in src/site.css), so it costs the
 * compositor, not the CPU.
 *
 * `angle` tilts the whole flow; `top` places the bands' centre line (in % of the box);
 * `far={false}` keeps only the two thin streaks (where a wide blurred band would read as a smear).
 */
const Ribbon = ({
  className,
  angle = -13,
  top = 52,
  far = true,
  near = true,
}: {
  className?: string;
  angle?: number;
  top?: number;
  far?: boolean;
  near?: boolean;
}) => (
  <div aria-hidden className={cn("ribbon", className ?? "inset-0")} style={{ ["--rb-angle" as string]: `${angle}deg` }}>
    {far && <span className="ribbon__band ribbon__band--far" style={{ top: `calc(${top}% - 10%)` }} />}
    <span className="ribbon__band ribbon__band--mid" style={{ top: `calc(${top}% - 3%)` }} />
    {near && <span className="ribbon__band ribbon__band--near" style={{ top: `calc(${top}% + 6%)` }} />}
  </div>
);

export default Ribbon;
