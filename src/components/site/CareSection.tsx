import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/**
 * Care after launch, shown on the real thing: three screens of the MYVE Portál client app
 * (demo client, a fictional café), in real phone frames. Rebuilt 2026-12-04 evening on Vít's
 * notes: three phones of different heights, a different header on each and one sticking out
 * read as careless; on a phone the swipe row was „hrozně blbá“. Now: desktop = three identical
 * phones on one floor line; phone = one device that changes screen, the three captions as tabs.
 */
const SCREENS = [
  { src: "/system/portal-projekt-logo.webp", alt: "MYVE Portál: průběh projektu", label: "Průběh projektu a týdenní zápisy" },
  { src: "/system/portal-chat.webp", alt: "MYVE Portál: chat se studiem s přílohou", label: "Chat s námi, i s přílohami" },
  { src: "/system/portal-projekt-druhy.webp", alt: "MYVE Portál: druhý projekt téhož klienta", label: "Všechny vaše projekty na jednom místě" },
];

/** A phone as it looks in the hand: dark bezel, rounded screen, the island, a floor shadow. */
export const PhoneFrame = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("relative", className)}>
    <div className="relative rounded-[13%/6%] bg-[var(--device)] p-[3.2%] shadow-[0_40px_60px_-30px_rgb(0_0_0/0.45)]">
      <div className="relative overflow-hidden rounded-[10.5%/4.9%] bg-white aspect-[640/1385]">
        {children}
        <span aria-hidden className="absolute left-1/2 top-[1.4%] h-[2.9%] w-[30%] -translate-x-1/2 rounded-full bg-[#0d0b10]" />
      </div>
    </div>
  </div>
);

const CareSection = () => {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const inView = useInView(ref, { margin: "-20% 0px" });
  const [cur, setCur] = useState(0);

  // the phone version moves on by itself while the section is on screen
  useEffect(() => {
    if (reduced || !inView) return;
    const id = window.setTimeout(() => setCur((c) => (c + 1) % SCREENS.length), 3400);
    return () => window.clearTimeout(id);
  }, [cur, inView, reduced]);

  return (
    <section id="portal" ref={ref} aria-labelledby="care-h" className="relative py-[var(--sec)] overflow-x-clip">
      <div className="container mx-auto px-4 sm:px-6 lg:px-12">
        <div className="max-w-3xl">
          <h2 id="care-h" className="t-h2 text-foreground">Po spuštění zůstáváme s vámi</h2>
          <p className="t-lead text-muted-foreground mt-5 max-w-2xl">
            Údržba, zabezpečení a doména jsou v jednom měsíčním poplatku. Průběh práce, zápisy a zprávy pro nás máte v aplikaci MYVE Portál, v telefonu i v počítači.
          </p>
        </div>

        {/* desktop + tablet: three identical phones on one floor line */}
        <div className="hidden sm:grid grid-cols-3 gap-8 lg:gap-14 mt-16 lg:mt-20 max-w-[60rem] mx-auto items-start">
          {SCREENS.map((s) => (
            <figure key={s.src}>
              <PhoneFrame>
                <img src={s.src} alt={s.alt} width={640} height={1385} loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover object-top" />
              </PhoneFrame>
              <figcaption className="mt-6 min-h-[3em] text-center font-display font-semibold text-[15px] leading-snug text-foreground">{s.label}</figcaption>
            </figure>
          ))}
        </div>

        {/* phone: one device, the screen changes; the captions are the tabs */}
        <div className="sm:hidden mt-12">
          <PhoneFrame className="mx-auto w-[64%] max-w-[260px]">
            {SCREENS.map((s, i) => (
              <img
                key={s.src}
                src={s.src}
                alt={i === cur ? s.alt : ""}
                aria-hidden={i !== cur}
                width={640}
                height={1385}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-500"
                style={{ opacity: i === cur ? 1 : 0 }}
              />
            ))}
          </PhoneFrame>
          <div role="tablist" aria-label="Obrazovky MYVE Portálu" className="mt-8 flex flex-col">
            {SCREENS.map((s, i) => (
              <button
                key={s.src}
                role="tab"
                aria-selected={i === cur}
                onClick={() => setCur(i)}
                className={cn(
                  "min-h-11 flex items-center gap-3 text-left font-display font-semibold text-[15px] transition-colors",
                  i === cur ? "text-foreground" : "text-muted-foreground",
                )}
              >
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full shrink-0 transition-colors"
                  style={{ background: i === cur ? "var(--rb-magenta)" : "rgb(var(--ink-rgb) / 0.15)" }}
                />
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default CareSection;
