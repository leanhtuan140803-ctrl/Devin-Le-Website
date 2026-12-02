import Navigation from '@/components/Navigation';
import Hero from '@/components/Hero';
import Education from '@/components/Education';
import Experience from '@/components/Experience';
import Projects from '@/components/Projects';
import Leadership from '@/components/Leadership';
import CVSection from '@/components/CVSection';
import Contact from '@/components/Contact';
import Footer from '@/components/Footer';
import BackToTop from '@/components/BackToTop';
import ScrollProgress from '@/components/ScrollProgress';
import IntroCurtain from '@/components/IntroCurtain';
import BuildingStage from '@/components/BuildingStage';

export default function Home() {
  return (
    <>
      {/* Skip to main content — keyboard accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-burnt-orange focus:text-white focus:px-4 focus:py-2 focus:rounded focus:font-medium focus:shadow-lg"
      >
        Skip to main content
      </a>
      <IntroCurtain />
      <ScrollProgress />
      <Navigation />
      <main id="main-content">
        <Hero />
        {/* The building: each section below is a level of the tower beside it */}
        <div className="building-zone relative">
          <BuildingStage />
          <Education />
          <Experience />
          <Projects />
          <Leadership />
          <CVSection />
          <Contact />
        </div>
      </main>
      <Footer />
      <BackToTop />
    </>
  );
}
