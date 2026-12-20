import { CoachMotion } from "@/components/layout/motion";
import { SearchForm } from "@/components/search/search-form";
import { PinkCity } from "./pink-city";

export function HeroSection() {
  return (
    <section className="journey">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="scenery">
          <div className="relative z-10">
            <h1 className="font-heading">Where are <br />you headed?</h1>
            <p>Compare bus times, fares and seats.</p>
          </div>
          <PinkCity />
          <CoachMotion />
        </div>
        <SearchForm />
      </div>
    </section>
  );
}
