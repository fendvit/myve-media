import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { unstable_HistoryRouter as HistoryRouter, Routes, Route } from "react-router-dom";
import { history } from "./lib/pageTransition";
import ScrollToTop from "./components/ScrollToTop";
import SmoothScroll from "./components/SmoothScroll";
import Index from "./pages/Index";
import Admin from "./pages/Admin";
import Projects from "./pages/Projects";
import ProjectDetail from "./pages/ProjectDetail";
import HowWeWork from "./pages/HowWeWork";
import NotFound from "./pages/NotFound";
import ResetPassword from "./pages/ResetPassword";
import Privacy from "./pages/Privacy";
import ServicePage from "./pages/ServicePage";
import Services from "./pages/Services";
import Legal from "./pages/Legal";
import Blog from "./pages/Blog";
import BlogPost from "./pages/BlogPost";
import AiCheck from "./pages/AiCheck";
import { SERVICES } from "./seo/content";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      {/* own history: every change of page runs as a view transition (src/lib/pageTransition.ts) */}
      <HistoryRouter history={history}>
        <SmoothScroll />
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/projekty" element={<Projects />} />
          <Route path="/projekty/:slug" element={<ProjectDetail />} />
          <Route path="/jak-to-delame" element={<HowWeWork />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/zasady-ochrany-osobnich-udaju" element={<Privacy />} />
          <Route path="/sluzby" element={<Services />} />
          <Route path="/pravni-informace" element={<Legal />} />
          <Route path="/blog" element={<Blog />} />
          <Route path="/ai-kontrola-webu" element={<AiCheck />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
          {SERVICES.map((s) => (
            <Route key={s.path} path={s.path} element={<ServicePage data={s} />} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </HistoryRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
