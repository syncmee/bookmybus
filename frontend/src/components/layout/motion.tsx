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
        gsap.from(scene, { xPercent: -5, duration: 0.85, ease: "power3.out" });
        gsap.to(scene.querySelector(".coach"), {
          xPercent: 28, ease: "none",
          scrollTrigger: { trigger: scene, start: "top top", end: "bottom top", scrub: true },
        });
      }
    });
    return () => media.revert();
  }, []);
  return null;
}
