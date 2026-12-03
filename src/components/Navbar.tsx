import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import logoMyve from "@/assets/logo-myve.png";
import ConsultationDialog from "@/components/ConsultationDialog";
import GradientRimButton from "@/components/ui/GradientRimButton";

const allNavLinks: { label: string; href: string; type?: "route" }[] = [
  { label: "Služby", href: "/sluzby", type: "route" },
  { label: "Automatizace", href: "/automatizace-pro-firmy", type: "route" },
  { label: "Projekty", href: "/projekty", type: "route" },
  { label: "Jak to děláme", href: "/jak-to-delame", type: "route" },
  { label: "AI kontrola webu", href: "/ai-kontrola-webu", type: "route" },
  { label: "Reference", href: "#references" },
  { label: "O nás", href: "#about" },
];

/** The one ask, one click away from anywhere on the site. */
const NavCta = ({ source, onClick }: { source: string; onClick?: () => void }) => (
  <ConsultationDialog source={source}>
    <GradientRimButton as="button" variant="filled" size="md" onClick={onClick}>
      Konzultace zdarma
    </GradientRimButton>
  </ConsultationDialog>
);

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // The references section only renders once there are testimonials, so the
  // anchor would scroll nowhere while the table is empty.
  const { data: hasTestimonials } = useQuery({
    queryKey: ["testimonials-exist"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("testimonials")
        .select("id", { count: "exact", head: true })
        .eq("visible", true);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
  });

  const navLinks = allNavLinks.filter(
    (link) => link.href !== "#references" || hasTestimonials
  );

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, link: { href: string; type?: string }) => {
    e.preventDefault();
    setMobileOpen(false);
    if (link.type === "route") {
      navigate(link.href);
      return;
    }
    const id = link.href.replace("#", "");
    if (location.pathname !== "/") {
      navigate("/#" + id);
    } else {
      const el = document.getElementById(id);
      if (el) {
        if (window.__lenis) window.__lenis.scrollTo(el);
        else el.scrollIntoView({ behavior: "smooth" });
      } else {
        window.location.hash = id;
      }
    }
  };

  const handleLogoClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMobileOpen(false);
    if (location.pathname !== "/") {
      navigate("/");
    } else {
      if (window.__lenis) window.__lenis.scrollTo(0);
      else window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <motion.nav
      className={`vt-nav fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? "bg-background/85 backdrop-blur-xl border-b border-border shadow-sm" : ""
      }`}
      initial={{ y: -100 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.6 }}
    >
      <div className="container mx-auto px-6 lg:px-12 flex items-center justify-between h-16 lg:h-20">
        <a href="/" onClick={handleLogoClick} className="flex items-center">
          <img src={logoMyve} alt="Logo MYVE" className="h-16 md:h-20 lg:h-32 w-auto" />
        </a>

        {/* Desktop nav */}
        <div className="hidden lg:flex items-center gap-7">
          {navLinks.map((link) => (
            <a
              key={link.href}
              href={link.type === "route" ? link.href : "/" + link.href}
              onClick={(e) => handleNavClick(e, link)}
              className="text-muted-foreground hover:text-foreground text-sm font-medium whitespace-nowrap transition-colors relative group"
            >
              {link.label}
              <span className="absolute -bottom-1 left-0 w-0 h-0.5 rounded-full bg-primary group-hover:w-full transition-all duration-300" />
            </a>
          ))}
          <NavCta source="navbar" />
        </div>

        {/* Mobile toggle */}
        {/* 44×44 hit area (UX-004); the icon keeps its size */}
        <button
          className="lg:hidden text-foreground -mr-2.5 inline-flex h-11 w-11 items-center justify-center"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label={mobileOpen ? "Zavřít menu" : "Otevřít menu"}
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
        >
          <div className="space-y-1.5">
            <span
              className={`block w-6 h-0.5 bg-foreground transition-transform ${mobileOpen ? "rotate-45 translate-y-2" : ""}`}
            />
            <span className={`block w-6 h-0.5 bg-foreground transition-opacity ${mobileOpen ? "opacity-0" : ""}`} />
            <span
              className={`block w-6 h-0.5 bg-foreground transition-transform ${mobileOpen ? "-rotate-45 -translate-y-2" : ""}`}
            />
          </div>
        </button>
      </div>

      {/* Mobile menu */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            id="mobile-menu"
            className="lg:hidden bg-background/95 backdrop-blur-xl border-b border-border"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="container mx-auto px-6 py-4 flex flex-col gap-1">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.type === "route" ? link.href : "/" + link.href}
                  className="text-muted-foreground hover:text-foreground text-base font-medium transition-colors py-2.5"
                  onClick={(e) => handleNavClick(e, link)}
                >
                  {link.label}
                </a>
              ))}
              <div className="pt-4">
                <NavCta source="navbar-mobile" onClick={() => setMobileOpen(false)} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.nav>
  );
};

export default Navbar;
