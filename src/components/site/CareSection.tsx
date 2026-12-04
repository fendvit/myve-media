import { useRef } from "react";
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from "framer-motion";

/**
 * Care after launch, shown on the real thing: three screens of the MYVE Portál client app
 * (demo client, a fictional café). Side by side on a desktop, a swipe row on a phone.
 */
const SCREENS = [
  { src: "/portal-mock/projekt-logo.jpg", alt: "MYVE Portál: průběh projektu s logem klienta", label: "Průběh projektu a týdenní zápisy" },
  { src: "/portal-mock/chat.jpg", alt: "MYVE Portál: chat se studiem s přílohou", label: "Chat s námi, i s přílohami" },
  { src: "/portal-mock/projekt-druhy.jpg", alt: "MYVE Portál: druhý projekt téhož klienta", label: "Všechny vaše projekty na jednom místě" },
];

const Phone = ({ s, i, p }: { s: (typeof SCREENS)[number]; i: number; p: MotionValue<number> }) => {
  const reduced = useReducedMotion();
  const y = useTransform(p, [0, 1], reduced ? [0, 0] : [[40, 0, 70][i], [-20, -60, 0][i]]);
  return (
    <motion.figure style={{ y }} className={["snap-center shrink-0 w-[68vw] max-w-[290px] sm:w-auto sm:max-w-none", i === 1 ? "lg:-mt-[8vh]" : "lg:mt-[4vh]"].join(" ")}>
      <img
        src={s.src}
        alt={s.alt}
        width={640}
        height={1385}
        loading="lazy"
        decoding="async"
        className="block w-full rounded-[28px] border border-[rgb(var(--ink-rgb)/0.12)] bg-white shadow-[0_30px_60px_-30px_rgb(0_0_0/0.35)]"
      />
      <figcaption className="mt-4 font-display font-semibold text-[15px] text-foreground">{s.label}</figcaption>
    </motion.figure>
  );
};

const CareSection = () => {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <section id="portal" ref={ref} aria-labelledby="care-h" className="relative py-[var(--sec)] overflow-x-clip">
      <div className="container mx-auto px-4 sm:px-6 lg:px-12">
        <div className="max-w-3xl">
          <h2 id="care-h" className="t-h2 text-foreground">Po spuštění zůstáváme s vámi</h2>
          <p className="t-lead text-muted-foreground mt-5 max-w-2xl">
            Údržba, zabezpečení a doména jsou v jednom měsíčním poplatku. Průběh práce, zápisy a zprávy pro nás máte v aplikaci MYVE Portál, v telefonu i v počítači.
          </p>
        </div>
      </div>
      <div className="mt-12 lg:mt-20 container mx-auto px-0 sm:px-6 lg:px-12">
        <div className="no-scrollbar flex sm:grid sm:grid-cols-3 gap-5 sm:gap-6 lg:gap-12 overflow-x-auto sm:overflow-visible snap-x snap-mandatory px-4 sm:px-0 pb-2 lg:max-w-[64rem] lg:mx-auto">
          {SCREENS.map((s, i) => (
            <Phone key={s.src} s={s} i={i} p={scrollYProgress} />
          ))}
        </div>
      </div>
    </section>
  );
};

export default CareSection;
