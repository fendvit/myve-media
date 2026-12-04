import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import GradientRimButton from "@/components/ui/GradientRimButton";
import { AI_TEASER } from "@/seo/content";
import { track } from "@/lib/track";

// The AI kontrola webu entry point on other pages (homepage, /sluzby): type a URL here and
// /ai-kontrola-webu?url=… runs the check at once. Words in src/seo/content.ts (AI_TEASER),
// the same sentence the static HTML and llms.txt carry. Rehaul 2026-12-04: a white sheet on
// the paper, the field and button in the site's own look.
const AiCheckTeaser = ({ source }: { source: string }) => {
  const [url, setUrl] = useState("");
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const go = (e: FormEvent) => {
    e.preventDefault();
    track("ai_check_teaser", { source });
    navigate(url.trim() ? `/ai-kontrola-webu?url=${encodeURIComponent(url.trim())}` : "/ai-kontrola-webu");
  };
  return (
    <section className="pb-[var(--sec)]" aria-labelledby={`ai-teaser-${source}`}>
      <motion.div
        initial={reduced ? false : { opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.6, ease: [0.2, 0.7, 0.2, 1] }}
        className="container mx-auto px-4 sm:px-6 lg:px-12"
      >
        <div className="relative overflow-hidden rounded-2xl bg-card border border-border p-6 sm:p-10 lg:p-14 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-8 lg:gap-16 items-end">
          {/* the score, as the tool shows it: one thin ring in the ribbon's colours */}
          <div>
            <div className="flex items-center gap-5">
              <svg viewBox="0 0 44 44" className="w-14 h-14 sm:w-16 sm:h-16 -rotate-90 shrink-0" aria-hidden>
                <defs>
                  <linearGradient id={`ai-ring-${source}`} x1="0" x2="1">
                    <stop offset="0" stopColor="var(--rb-coral)" />
                    <stop offset="1" stopColor="var(--rb-violet)" />
                  </linearGradient>
                </defs>
                <circle cx="22" cy="22" r="19" fill="none" stroke="rgb(var(--ink-rgb) / 0.08)" strokeWidth="4" />
                <circle cx="22" cy="22" r="19" fill="none" stroke={`url(#ai-ring-${source})`} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(2 * Math.PI * 19 * 0.92).toFixed(1)} 200`} />
              </svg>
              <p className="text-sm text-muted-foreground leading-snug max-w-[18ch]">
                <span className="t-num block text-2xl text-foreground">92/100</span>
                skóre webu myve.media
              </p>
            </div>
            <h2 id={`ai-teaser-${source}`} className="t-h2 text-foreground mt-6 text-[clamp(1.7rem,4.6vw,2.9rem)]">
              Vidí váš web umělá inteligence?
            </h2>
            <p className="text-muted-foreground text-base sm:text-lg leading-relaxed mt-4 max-w-xl">{AI_TEASER}</p>
          </div>
          <form onSubmit={go} noValidate className="flex flex-col sm:flex-row gap-3">
            <label htmlFor={`ai-teaser-url-${source}`} className="sr-only">Adresa webu</label>
            <input
              id={`ai-teaser-url-${source}`}
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              spellCheck={false}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="vasweb.cz"
              className="w-full h-[54px] rounded-[10px] border border-input bg-background px-4 text-base text-foreground placeholder:text-muted-foreground/80 outline-none focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-1"
            />
            <GradientRimButton as="button" variant="filled" size="lg" type="submit">
              Zkontrolovat zdarma
              <ArrowRight className="btn__arrow w-[18px] h-[18px]" aria-hidden />
            </GradientRimButton>
          </form>
        </div>
      </motion.div>
    </section>
  );
};

export default AiCheckTeaser;
