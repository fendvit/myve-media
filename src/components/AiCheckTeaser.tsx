import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import GradientRimButton from "@/components/ui/GradientRimButton";
import { AI_TEASER } from "@/seo/content";
import { track } from "@/lib/track";

// The AI kontrola webu entry point on other pages (homepage, /sluzby): type a URL here and
// /ai-kontrola-webu?url=… runs the check at once. Words in src/seo/content.ts (AI_TEASER),
// the same sentence the static HTML and llms.txt carry.
const AiCheckTeaser = ({ source }: { source: string }) => {
  const [url, setUrl] = useState("");
  const navigate = useNavigate();
  const go = (e: FormEvent) => {
    e.preventDefault();
    track("ai_check_teaser", { source });
    navigate(url.trim() ? `/ai-kontrola-webu?url=${encodeURIComponent(url.trim())}` : "/ai-kontrola-webu");
  };
  return (
    <section className="py-14 lg:py-20 border-t border-border" aria-labelledby={`ai-teaser-${source}`}>
      <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-80px" }}
        transition={{ duration: 0.5 }} className="container mx-auto px-6 lg:px-12 max-w-5xl">
        <div className="rounded-3xl border border-primary/30 p-6 sm:p-10 lg:p-12"
          style={{ background: "linear-gradient(135deg, hsl(var(--primary) / 0.12), transparent 70%)" }}>
          <h2 id={`ai-teaser-${source}`} className="display-type text-foreground text-[clamp(1.7rem,4vw,3rem)] normal-case">
            Vidí váš web umělá inteligence?
          </h2>
          <p className="text-muted-foreground text-lg leading-relaxed mt-4 max-w-3xl">{AI_TEASER}</p>
          <form onSubmit={go} noValidate className="mt-8 flex flex-col sm:flex-row gap-3">
            <label htmlFor={`ai-teaser-url-${source}`} className="sr-only">Adresa webu</label>
            <input id={`ai-teaser-url-${source}`} type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false}
              value={url} onChange={(e) => setUrl(e.target.value)} placeholder="vasweb.cz"
              className="w-full h-14 rounded-xl border border-border bg-card px-4 text-base text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary/60 sm:flex-1" />
            <GradientRimButton as="button" variant="filled" type="submit" className="justify-center">
              <span className="whitespace-nowrap">Zkontrolovat zdarma</span>
              <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
            </GradientRimButton>
          </form>
        </div>
      </motion.div>
    </section>
  );
};

export default AiCheckTeaser;
