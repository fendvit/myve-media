import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Phone } from "lucide-react";
import logoMyve from "@/assets/logo-myve-crop.png";
import ConsultationDialog from "@/components/ConsultationDialog";
import GradientRimButton from "@/components/ui/GradientRimButton";
import { BUSINESS } from "@/seo/content";
import { FUNNEL_EVENTS, track } from "@/lib/track";
import { cn } from "@/lib/utils";
import ThemeToggle from "@/components/site/ThemeToggle";

const NAV: { label: string; href: string }[] = [
  { label: "Služby", href: "/sluzby" },
  { label: "Automatizace", href: "/automatizace-pro-firmy" },
  { label: "Projekty", href: "/projekty" },
  { label: "Jak to děláme", href: "/jak-to-delame" },
  { label: "AI kontrola webu", href: "/ai-kontrola-webu" },
];

/**
 * Header: logo, five links, the one ask. Clear over the hero, paper + hairline once the page
 * moves. On a phone: logo, a call button, the menu; the menu slides down as the same surface
 * as the header, links following, the page dimmed behind it.
 */
const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const go = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    setOpen(false);
    if (href === location.pathname) {
      if (window.__lenis) window.__lenis.scrollTo(0);
      else window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    navigate(href);
  };

  const solid = scrolled || open;

  return (
    <>
      <nav
        aria-label="Hlavní navigace"
        className={cn(
          "vt-nav fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow] duration-300",
          solid ? "bg-[rgb(var(--paper-rgb)/0.86)] backdrop-blur-xl shadow-[0_1px_0_hsl(var(--border))]" : "bg-transparent",
        )}
      >
        <div className="container mx-auto px-4 sm:px-6 lg:px-12 h-16 lg:h-[76px] flex items-center justify-between gap-6">
          <a href="/" onClick={(e) => go(e, "/")} className="flex items-center shrink-0 min-h-11" aria-label="MYVE, úvodní stránka">
            <img src={logoMyve} alt="MYVE" width={310} height={65} className="h-[26px] lg:h-[30px] w-auto" />
          </a>

          <div className="hidden lg:flex items-center gap-1">
            {NAV.map((l) => {
              const here = location.pathname === l.href;
              return (
                <a
                  key={l.href}
                  href={l.href}
                  onClick={(e) => go(e, l.href)}
                  aria-current={here ? "page" : undefined}
                  className={cn(
                    "px-3 py-2 rounded-md text-[15px] font-medium transition-colors",
                    here ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {l.label}
                </a>
              );
            })}
            <ThemeToggle className="ml-1 mr-2" />
            <ConsultationDialog source="navbar">
              <GradientRimButton as="button" variant="filled" size="md">
                Konzultace zdarma
              </GradientRimButton>
            </ConsultationDialog>
          </div>

          <div className="lg:hidden flex items-center gap-1 -mr-2">
            <ThemeToggle />
            <a
              href={`tel:${BUSINESS.phone}`}
              onClick={() => track(FUNNEL_EVENTS.callClick, { source: "navbar-mobile-icon" })}
              aria-label={`Zavolat ${BUSINESS.phoneDisplay}`}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground"
            >
              <Phone className="w-[18px] h-[18px]" aria-hidden />
            </a>
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-label={open ? "Zavřít menu" : "Otevřít menu"}
              aria-expanded={open}
              aria-controls="mobile-menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-foreground"
            >
              <span className="relative block w-5 h-3">
                <span className={cn("absolute left-0 right-0 h-[2px] rounded bg-current transition-transform duration-300", open ? "top-[5px] rotate-45" : "top-0")} />
                <span className={cn("absolute left-0 right-0 h-[2px] rounded bg-current transition-transform duration-300", open ? "top-[5px] -rotate-45" : "top-[10px]")} />
              </span>
            </button>
          </div>
        </div>

        <AnimatePresence>
          {open && (
            <motion.div
              id="mobile-menu"
              className="lg:hidden overflow-hidden"
              initial={{ height: 0 }}
              animate={{ height: "auto" }}
              exit={{ height: 0 }}
              transition={{ duration: 0.4, ease: [0.65, 0, 0.35, 1] }}
            >
              <div className="container mx-auto px-4 sm:px-6 pt-2 pb-6">
                <ul>
                  {[{ label: "Úvod", href: "/" }, ...NAV, { label: "Blog", href: "/blog" }].map((l, i) => (
                    <motion.li
                      key={l.href}
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.3, delay: 0.05 + i * 0.035 }}
                    >
                      <a
                        href={l.href}
                        onClick={(e) => go(e, l.href)}
                        aria-current={location.pathname === l.href ? "page" : undefined}
                        className="flex items-center justify-between py-3 font-display text-[1.35rem] font-semibold tracking-tight text-foreground active:opacity-60"
                      >
                        {l.label}
                        <ArrowRight className="w-4 h-4 text-muted-foreground" aria-hidden />
                      </a>
                    </motion.li>
                  ))}
                </ul>
                <div className="mt-5">
                  <ConsultationDialog source="navbar-mobile">
                    <GradientRimButton as="button" variant="filled" size="lg" className="w-full">
                      Konzultace zdarma
                    </GradientRimButton>
                  </ConsultationDialog>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      <AnimatePresence>
        {open && (
          <motion.div
            aria-hidden
            className="lg:hidden fixed inset-0 z-40 bg-[rgb(var(--ink-rgb)/0.3)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
            onClick={() => setOpen(false)}
          />
        )}
      </AnimatePresence>
    </>
  );
};

export default Navbar;
