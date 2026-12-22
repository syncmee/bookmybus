import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Clock3 } from "lucide-react";
import { HeroSection } from "@/components/home/hero-section";
import { istToday } from "@/lib/format";
import { connection } from "next/server";

const routes = [
  { from: "Delhi", to: "Jaipur", duration: "5h", photo: "jaipur" },
  { from: "Mumbai", to: "Goa", duration: "11h 30m", photo: "goa" },
  { from: "Delhi", to: "Agra", duration: "3h 30m", photo: "agra" },
  { from: "Mumbai", to: "Pune", duration: "5h" },
  { from: "Bengaluru", to: "Hyderabad", duration: "9h" },
  { from: "Chennai", to: "Bengaluru", duration: "6h 30m" },
];

export default async function HomePage() {
  await connection();
  const date = new Date(Date.parse(istToday()) + 86400000).toISOString().slice(0, 10);

  return (
    <>
      <HeroSection />
      <section className="timetable mx-auto max-w-6xl px-4 pt-12 pb-20 sm:px-6" aria-labelledby="routes">
        <h2 id="routes" className="font-heading text-4xl font-extrabold tracking-tight">Popular routes</h2>
        <p className="mt-1 text-muted-foreground">Explore departures for tomorrow</p>
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {routes.map(({ from, to, duration, photo }) => (
            <li key={from + to}>
              <Link
                className={photo ? "route-photo" : "route-link"}
                href={"/search?" + new URLSearchParams({ from: from.toLowerCase(), to: to.toLowerCase(), date })}
              >
                {photo && (
                  <Image
                    src={`/travel/${photo}.webp`}
                    alt=""
                    fill
                    sizes="(min-width: 1152px) 360px, (min-width: 768px) 33vw, 100vw"
                    className="object-cover"
                    style={{ objectPosition: photo === "jaipur" ? "50% 77%" : "50% 40%" }}
                  />
                )}
                <span className="relative font-heading text-xl font-bold">
                  {from} <ArrowRight className="mx-0.5 inline size-4" aria-label="to" /> {to}
                </span>
                <span className="relative flex items-center gap-1.5 text-sm">
                  <Clock3 className="size-4" aria-hidden /> {duration}
                </span>
                <span className="route-open"><ArrowUpRight className="size-5" aria-hidden /></span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
