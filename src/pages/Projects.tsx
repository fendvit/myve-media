import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Seo from "@/components/Seo";
import Finale from "@/components/site/Finale";
import { Piece } from "@/components/site/WorkScatter";
import { PAGES, breadcrumbLd } from "@/seo/content";

/**
 * /projekty — every project, shown the same plain way as on the home page (rehaul 2026-12-04):
 * the real screenshot, scattered in three sizes against the screen edges, name + one line +
 * links beside or under it. Concepts carry the „Vlastní koncept“ label.
 */
const Projects = () => {
  const { data: projects, isLoading } = useQuery({
    queryKey: ["all-projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("sort_order", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <Seo
        title={PAGES.projects.title}
        description={PAGES.projects.description}
        path="/projekty"
        jsonLd={[breadcrumbLd([{ name: "MYVE", path: "/" }, { name: "Projekty", path: "/projekty" }])]}
      />
      <Navbar />
      <main className="overflow-x-clip">
        <section className="pt-28 lg:pt-40 pb-14 lg:pb-20">
          <div className="container mx-auto px-4 sm:px-6 lg:px-12 max-w-5xl lg:max-w-none">
            <h1 className="t-hero text-foreground">Projekty</h1>
            <p className="t-lead text-muted-foreground mt-5 max-w-2xl">
              Weby, aplikace a systémy, které jsme postavili pro české firmy, a několik vlastních konceptů. U každého je odkaz na jeho podrobnosti.
            </p>
          </div>
        </section>

        <div className="flex flex-col gap-20 lg:gap-[22vh] pb-[var(--sec)]">
          {isLoading &&
            [0, 1].map((i) => <div key={i} className="mx-4 lg:mx-12 aspect-[1900/957] max-h-[70vh] rounded-[10px] bg-secondary" aria-hidden />)}
          {(projects ?? []).map((p, i) => (
            <Piece key={p.id} p={p} i={i} />
          ))}
        </div>

        <Finale source="projekty" />
      </main>
      <Footer />
    </div>
  );
};

export default Projects;
