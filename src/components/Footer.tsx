import { Link } from "react-router-dom";
import ThemeToggle from "@/components/site/ThemeToggle";

// Real links (services, firm, socials), the seat and contact (NAP for local SEO), the legal row,
// and the MYVE wordmark in the ribbon's colours, so big the footer cuts it off.
const COLS: { title: string; links: { label: string; to?: string; href?: string }[] }[] = [
  { title: "Služby", links: [
    { label: "Celý systém", to: "/sluzby" },
    { label: "Tvorba webů", to: "/tvorba-webu" },
    { label: "Automatizace pro firmy", to: "/automatizace-pro-firmy" },
    { label: "E-maily a automatizace", to: "/emailing-a-automatizace" },
    { label: "Aplikace na míru", to: "/aplikace-na-miru" },
    { label: "Sociální sítě a reklamy", to: "/sluzby#socialni-site" },
    { label: "Tvorba webů Jaroměř", to: "/tvorba-webu-jaromer" },
    { label: "AI kontrola webu zdarma", to: "/ai-kontrola-webu" },
  ] },
  { title: "MYVE", links: [
    { label: "Projekty", to: "/projekty" },
    { label: "Jak to děláme", to: "/jak-to-delame" },
    { label: "Blog", to: "/blog" },
    { label: "Klientský portál", href: "https://portal.myve.media" },
  ] },
  { title: "Sociální sítě", links: [
    { label: "Instagram", href: "https://www.instagram.com/myve.media/" },
    { label: "Facebook", href: "https://www.facebook.com/myve.media" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/v%C3%ADt-fendrych-7559643aa/" },
  ] },
];

const LINK = "inline-block py-2 text-[rgb(245_244_240/0.82)] underline-offset-4 decoration-[rgb(245_244_240/0.35)] hover:underline transition-colors";
const HEAD = "text-[rgb(245_244_240/0.55)] font-display text-sm mb-3";

const Footer = () => (
  <footer className="surface-ink relative overflow-hidden">
    <div className="container mx-auto px-4 sm:px-6 lg:px-12 pt-14 lg:pt-20">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-x-8 gap-y-12 text-[15px]">
        {COLS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <p className={HEAD}>{c.title}</p>
            <ul className="-my-2">
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.to ? (
                    <Link to={l.to} className={LINK}>{l.label}</Link>
                  ) : (
                    <a href={l.href} className={LINK} target="_blank" rel="noopener noreferrer">{l.label}</a>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <div>
          <p className={HEAD}>Sídlo</p>
          <address className="not-italic text-[rgb(245_244_240/0.82)] leading-relaxed">
            Vít Fendrych — MYVE<br />
            Obránců míru 449<br />
            551 01 Jaroměř<br />
            IČO 24512362
          </address>
        </div>
        <div>
          <p className={HEAD}>Kontakt</p>
          <div className="flex flex-col items-start text-[rgb(245_244_240/0.82)] leading-relaxed">
            <span>Vít Fendrych</span>
            <a href="tel:+420602513145" className={`${LINK} py-1.5`}>+420 602 513 145</a>
            <a href="mailto:info@myve.media" className={`${LINK} -mt-1.5 py-1.5`}>info@myve.media</a>
          </div>
        </div>
      </div>

      <div className="mt-12 lg:mt-16 flex flex-col md:flex-row md:items-center justify-between gap-4 text-sm text-[rgb(245_244_240/0.6)]">
        <p className="font-display">© {new Date().getFullYear()} MYVE — Making You Visible Everywhere</p>
        <nav aria-label="Právní informace" className="flex flex-wrap items-center gap-x-6 -my-2">
          <Link to="/zasady-ochrany-osobnich-udaju" className={LINK}>Ochrana osobních údajů</Link>
          <Link to="/pravni-informace" className={LINK}>Právní informace</Link>
          <Link to="/pravni-informace#cookies" className={LINK}>Cookies</Link>
          <ThemeToggle className="text-[rgb(245_244_240/0.6)] hover:text-[rgb(245_244_240/0.9)] transition-colors" />
        </nav>
      </div>
    </div>

    <div aria-hidden className="select-none pointer-events-none mt-8 lg:mt-10 overflow-hidden">
      <p
        className="-mb-[0.2em] font-display font-extrabold text-center leading-[0.82] tracking-[-0.06em] text-[clamp(5rem,30vw,30rem)] whitespace-nowrap"
        style={{
          background: "var(--ribbon)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          WebkitTextFillColor: "transparent",
          color: "transparent",
        }}
      >
        MYVE
      </p>
    </div>
  </footer>
);

export default Footer;
