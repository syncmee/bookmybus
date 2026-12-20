import Link from "next/link";
import { ArrowRight, Clock3 } from "lucide-react";
import { HeroSection } from "@/components/home/hero-section";
import { istToday } from "@/lib/format";
import { connection } from "next/server";

const routes = [
 ["Delhi","Jaipur","5h"],["Mumbai","Pune","5h"],["Bengaluru","Hyderabad","9h"],
 ["Chennai","Bengaluru","6h 30m"],["Delhi","Agra","3h 30m"],["Mumbai","Goa","11h 30m"]
];

export default async function HomePage(){
 await connection();
 const date = new Date(Date.parse(istToday())+86400000).toISOString().slice(0,10);
 return <>
  <HeroSection/>
  <section className="mx-auto max-w-6xl px-4 timetable pt-14 pb-20 sm:px-6" aria-labelledby="routes">
   <h2 id="routes" className="font-heading text-4xl font-bold tracking-tight">Popular routes</h2>
   <p className="mt-1 text-muted-foreground">Explore departures for tomorrow</p>
   <ul className="mt-7 grid gap-x-14 sm:grid-cols-2">
   {routes.map(([from,to,duration])=><li key={from+to}>
    <Link className="group flex items-center gap-2 border-b py-6 hover:text-primary" href={"/search?"+new URLSearchParams({from:from.toLowerCase(),to:to.toLowerCase(),date})}>
      <span className="grow font-heading text-lg font-semibold sm:text-xl">{from} <ArrowRight className="mx-1 inline size-5 text-primary" aria-label="to"/> {to}</span>
      <Clock3 className="size-4 text-muted-foreground" aria-hidden="true"/><span className="tnum text-sm text-muted-foreground">{duration}</span>
    </Link></li>)}
   </ul>
  </section>
 </>
}
