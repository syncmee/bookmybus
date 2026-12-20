import "@testing-library/jest-dom/vitest";

// jsdom lacks matchMedia; reduced-motion checks in components rely on it.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
afterEach(cleanup);
