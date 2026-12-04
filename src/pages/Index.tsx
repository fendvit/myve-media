import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Seo from "@/components/Seo";
import AiCheckTeaser from "@/components/AiCheckTeaser";
import TestimonialsSection from "@/components/TestimonialsSection";
import HeroSystem from "@/components/site/HeroSystem";
import SystemSection from "@/components/site/SystemSection";
import WorkScatter from "@/components/site/WorkScatter";
import NumbersRow from "@/components/site/NumbersRow";
import TermsSection from "@/components/site/TermsSection";
import CareSection from "@/components/site/CareSection";
import HomeFaq from "@/components/site/HomeFaq";
import Finale from "@/components/site/Finale";
import { PAGES } from "@/seo/content";

/**
 * Home (rehaul 2026-12-04). One idea top to bottom: the ribbon of the MYVE mark runs through
 * the firm's system. Hero (the frame that becomes web → automation → app → care) → the path of
 * one inquiry → the real work → the numbers → the terms (ink) → care after launch → the free
 * AI check → questions → the close, where the ribbon comes back.
 */
const Index = () => {
  const location = useLocation();

  useEffect(() => {
    if (location.hash) {
      const id = location.hash.replace("#", "");
      setTimeout(() => {
        const el = document.getElementById(id);
        if (!el) return;
        if (window.__lenis) window.__lenis.scrollTo(el, { offset: -72 });
        else el.scrollIntoView({ behavior: "smooth" });
      }, 100);
    }
  }, [location]);

  return (
    <div className="min-h-screen bg-background">
      <Seo title={PAGES.home.title} description={PAGES.home.description} path="/" />
      <Navbar />
      <main>
        <HeroSystem />
        <SystemSection />
        <WorkScatter />
        <NumbersRow />
        <TermsSection />
        <CareSection />
        <TestimonialsSection />
        <AiCheckTeaser source="home" />
        <HomeFaq />
        <Finale />
      </main>
      <Footer />
    </div>
  );
};

export default Index;
