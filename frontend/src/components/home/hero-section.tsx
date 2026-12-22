import Image from "next/image";
import { JourneyMotion } from "@/components/layout/motion";
import { SearchForm } from "@/components/search/search-form";

export function HeroSection() {
  return (
    <section className="journey">
      <div className="scenery">
        <div className="mountain-road">
          <Image
            src="/travel/mountain-road.webp"
            alt=""
            fill
            preload
            sizes="100vw"
            className="object-cover"
          />
        </div>
        <div className="relative mx-auto w-full max-w-6xl px-4 sm:px-6">
          <h1 className="font-heading">
            Where are <br />you <span className="destination">headed?
              <svg aria-hidden="true" viewBox="0 0 320 22" fill="none">
                <path pathLength="1" stroke="currentColor" strokeWidth="6" strokeLinecap="round" d="M5 17Q142 -4 313 9"/>
              </svg>
            </span>
          </h1>
          <p>Compare bus times, fares and seats.</p>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SearchForm />
      </div>
      <JourneyMotion />
    </section>
  );
}
