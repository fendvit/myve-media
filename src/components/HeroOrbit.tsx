import { useCallback, useEffect, useRef } from "react";
import { motion, transform, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowRight } from "lucide-react";
import {
  CUT_ASPECT,
  FRAME_COUNT,
  frameSrc,
  getNearestFrame,
  onFrameLoaded,
  preloadOrbitFrames,
} from "@/lib/orbitFrames";
import ConsultationDialog from "@/components/ConsultationDialog";
import CallLink from "@/components/CallLink";
import GradientRimButton from "@/components/ui/GradientRimButton";

/*
 * The hero, rebuilt 2026-12-03 at Vít's ask: „the text would be behind me, like I'm the rotating
 * one there … just one simple text, and under it the two buttons“. Three layers on a dark stage:
 * the giant MYVE wordmark, Vít cut out of the frames in front of it (he turns once around as the
 * page scrolls), and below him the one sentence (the H1, his line from 2026-11-22) + Konzultace
 * and Zavolat. The offer and both buttons are on the first screen from the first paint, as the
 * conversion audit (2026-11-22) asked; the 107 other frames load only once the visitor scrolls.
 */

const H1 = "Weby, aplikace a automatizace, které vaší firmě šetří čas a přivádějí zákazníky.";

/** The stage: the orange light behind him and the floor he stands on (was baked into the frames). */
const Stage = () => (
  <>
    <div
      aria-hidden
      className="absolute inset-0 pointer-events-none"
      style={{
        background:
          "radial-gradient(ellipse 34% 40% at 50% 46%, hsl(var(--primary) / 0.26), transparent 72%), radial-gradient(ellipse 60% 22% at 50% 78%, hsl(var(--primary) / 0.10), transparent 70%)",
      }}
    />
  </>
);

/** Giant wordmark, behind him. Decorative: the H1 below carries the words for readers and search. */
const Wordmark = () => (
  <div
    aria-hidden
    className="display-type select-none whitespace-nowrap text-center text-[min(26vw,30svh)] lg:text-[min(22vw,38vh)] leading-[0.8] tracking-[-0.02em] bg-clip-text text-transparent"
    style={{
      backgroundImage:
        "linear-gradient(180deg, hsl(var(--foreground)) 0%, hsl(var(--foreground)) 45%, hsl(var(--primary)) 130%)",
    }}
  >
    MYVE
  </div>
);

// Phones and tablets: the sentence and the buttons stacked under him, centred. Desktop (lg): he
// stands in the middle column (his width: 90vh × CUT_ASPECT ≈ 49vh), the sentence on his left,
// the buttons on his right, so nothing ever covers him.
const Copy = () => (
  <div className="container mx-auto px-5 lg:px-12">
    <div className="max-w-md mx-auto text-center lg:max-w-none lg:mx-0 lg:text-left lg:grid lg:grid-cols-[1fr_calc(49vh+2rem)_1fr] lg:items-end">
      <h1 className="font-display font-bold tracking-[-0.01em] text-foreground text-[clamp(1.15rem,1.4vw+0.6rem,1.75rem)] leading-[1.2] [text-wrap:balance] lg:max-w-[24rem]">
        {H1}
      </h1>
      <div className="mt-6 lg:mt-0 lg:col-start-3 flex flex-col items-stretch sm:flex-row sm:flex-wrap sm:items-center sm:justify-center lg:flex-col lg:items-end gap-3 [&_a]:whitespace-nowrap [&_button]:whitespace-nowrap">
        <ConsultationDialog source="hero">
          <GradientRimButton as="button" variant="filled">
            <span>Konzultace zdarma</span>
            <ArrowRight className="w-5 h-5" aria-hidden />
          </GradientRimButton>
        </ConsultationDialog>
        <CallLink source="hero" />
      </div>
    </div>
  </div>
);

// Where the figure stands: phones leave the lower third for the copy, desktop gives him the height.
// Short phones (≤ 700 px tall, e.g. 320×568) give him less height, so the copy stays below his chest.
const STAGE_BOX = "absolute inset-x-0 top-[9svh] h-[64svh] max-lg:[@media(max-height:700px)]:h-[52svh] lg:top-[8vh] lg:h-[90vh]";
// The legs fade into the floor on phones, so the buttons sit on a clean dark area.
const FIGURE_MASK = "[mask-image:linear-gradient(to_bottom,#000_62%,transparent_96%)] lg:[mask-image:linear-gradient(to_bottom,#000_80%,transparent_100%)]";

const HeroOrbit = () => {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameIndexRef = useRef(0);
  const reduced = useReducedMotion();

  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  const frameProgress = useTransform(scrollYProgress, [0, 1], [0, FRAME_COUNT - 1]);
  // Function transforms opt out of framer's WAAPI scroll handoff, which misbehaves with Lenis.
  const copyOpacity = useTransform(scrollYProgress, (v) => transform(v, [0.7, 0.95], [1, 0]));
  const wordScale = useTransform(scrollYProgress, (v) => transform(v, [0, 1], [1, 1.1]));
  const wordOpacity = useTransform(scrollYProgress, (v) => transform(v, [0.8, 1], [1, 0.25]));

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const img = getNearestFrame(frameIndexRef.current);
    if (!canvas || !ctx || !img) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      draw();
    };
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", resize);
    };
  }, [draw, reduced]);

  useEffect(() => {
    if (reduced) return;
    // The poster <img> shows frame 1 at once. The other 107 frames load only once the visitor
    // starts to scroll (or after 4 s on a desktop), so a phone visitor who calls never pays for them.
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      preloadOrbitFrames();
      off();
    };
    const events = ["scroll", "wheel", "touchstart", "keydown"] as const;
    const off = () => events.forEach((e) => window.removeEventListener(e, start));
    events.forEach((e) => window.addEventListener(e, start, { passive: true, once: true }));
    const timer = window.innerWidth >= 768 ? window.setTimeout(start, 4000) : undefined;
    const offLoaded = onFrameLoaded(() => draw());
    const unsub = frameProgress.on("change", (v) => {
      const next = Math.round(v);
      if (next !== frameIndexRef.current) {
        frameIndexRef.current = next;
        requestAnimationFrame(draw);
      }
    });
    return () => {
      offLoaded();
      unsub();
      off();
      if (timer) window.clearTimeout(timer);
    };
  }, [frameProgress, draw, reduced]);

  const figure = (
    <div className={`${STAGE_BOX} pointer-events-none`}>
      {/* the wordmark's top sits just above his head, so his head and shoulders cover its middle */}
      <motion.div
        style={reduced ? undefined : { scale: wordScale, opacity: wordOpacity }}
        className="absolute inset-x-0 top-[3%] lg:top-[5%] origin-[50%_30%]"
      >
        <Wordmark />
      </motion.div>
      <div className={`relative h-full mx-auto ${FIGURE_MASK}`} style={{ aspectRatio: String(CUT_ASPECT) }}>
        <img
          src={frameSrc(0)}
          alt="Vít Fendrych, MYVE"
          {...{ fetchpriority: "high" }}
          decoding="async"
          className="absolute inset-0 w-full h-full object-contain"
        />
        {!reduced && <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" aria-hidden />}
      </div>
    </div>
  );
  // Darkens the bottom on phones so the sentence and the buttons read over his fading legs.
  const shade = (
    <div className="absolute inset-x-0 bottom-0 h-[42%] bg-gradient-to-t from-background via-background/80 to-transparent pointer-events-none lg:hidden" />
  );

  if (reduced) {
    return (
      <section id="hero" className="relative h-[100svh] min-h-[560px] overflow-hidden bg-background">
        <Stage />
        {figure}
        {shade}
        <div className="absolute inset-x-0 bottom-0 pb-8 lg:pb-14">
          <Copy />
        </div>
      </section>
    );
  }

  return (
    <section id="hero" ref={sectionRef} className="relative h-[150svh] md:h-[170vh] bg-background">
      <div className="sticky top-0 h-[100svh] min-h-[560px] w-full overflow-hidden">
        <Stage />
        {figure}
        {shade}
        <motion.div style={{ opacity: copyOpacity }} className="absolute inset-x-0 bottom-0 pb-8 lg:pb-14">
          <Copy />
        </motion.div>
      </div>
    </section>
  );
};

export default HeroOrbit;
