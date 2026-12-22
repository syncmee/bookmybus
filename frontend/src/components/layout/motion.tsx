"use client";

import { usePathname } from "next/navigation";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export function Motion() {
  const pathname = usePathname();
  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("#main-content", {
        opacity: 0.65, duration: 0.26, ease: "power2.out", clearProps: "opacity",
      });
      const lenis = new Lenis({
        autoRaf: false,
        lerp: 0.15,
        prevent: (node) => node.matches('[role="listbox"], [role="dialog"]'),
      });
      const tick = (time: number) => lenis.raf(time * 1000);
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.lagSmoothing(0);
      gsap.ticker.add(tick);

      return () => {
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    });
    return () => media.revert();
  }, { dependencies: [pathname], revertOnUpdate: true });
  return null;
}

export function CoachMotion() {
  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const scene = document.querySelector(".pink-city");
      if (scene) {
        const select = gsap.utils.selector(scene);
        const coach = select(".city-coach");
        const wheels = select(".city-wheel");
        const roll = (distance: number) => distance * 180 / (25 * Math.PI);
        gsap.timeline({ defaults: { ease: "power3.out" } })
          .from(select(".city-sun"), { y: 58, duration: 1.4 }, 0)
          .from(select(".city-clouds"), { x: -42, duration: 3.8 }, 0)
          .from(select(".city-birds"), { x: -35, y: 18, duration: 2.4 }, 0)
          .from(coach, { x: -180, duration: 1.6 }, 0)
          .from(wheels, { rotation: roll(-180), svgOrigin: "0 0", duration: 1.6 }, 0);

        // The visible coach spans 450 SVG units, so a 20% advance rolls 90 units.
        gsap.timeline({
          defaults: { ease: "none" },
          scrollTrigger: { trigger: scene, start: "top top", end: "bottom top", scrub: true },
        })
          .to(coach, { xPercent: 20 }, 0)
          .to(select(".road-wheel"), { rotation: roll(90), svgOrigin: "0 0" }, 0)
          .to(select(".skyline"), { y: 18 }, 0)
          .to(select(".city-clouds"), { xPercent: 7 }, 0);
      }
    });
    return () => media.revert();
  }, []);
  return null;
}

export function JourneyMotion() {
  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.timeline({ defaults: { ease: "power3.out" } })
        .from(".mountain-road img", { scale: 1.14, duration: 2.5 }, 0)
        .from(".scenery h1, .scenery p", { y: 22, opacity: 0.3, stagger: 0.12, duration: 0.8 }, 0)
        .from(".journey .search-card", { y: 14, duration: 0.65, clearProps: "transform" }, 0.12);

      gsap.to(".mountain-road", {
        yPercent: 10,
        ease: "none",
        scrollTrigger: {
          trigger: ".scenery", start: "top top", end: "bottom top", scrub: true,
        },
      });
    });
    return () => media.revert();
  }, []);
  return null;
}
