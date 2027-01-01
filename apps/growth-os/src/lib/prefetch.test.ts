import { describe, expect, it } from "vitest";
import { isPrefetch } from "./prefetch";

const h = (o: Record<string, string>) => new Headers(o);

describe("isPrefetch", () => {
  it("detects Next.js, Chromium, Firefox and prerender prefetches", () => {
    expect(isPrefetch(h({ "next-router-prefetch": "1", rsc: "1" }))).toBe(true);
    expect(isPrefetch(h({ rsc: "1" }))).toBe(true);
    expect(isPrefetch(h({ "sec-purpose": "prefetch;prerender" }))).toBe(true);
    expect(isPrefetch(h({ purpose: "prefetch" }))).toBe(true);
    expect(isPrefetch(h({ "x-moz": "prefetch" }))).toBe(true);
  });
  it("treats a normal click or typed URL as a real visit", () => {
    expect(isPrefetch(h({ accept: "text/html", "sec-fetch-mode": "navigate", "sec-fetch-user": "?1" }))).toBe(false);
    expect(isPrefetch(h({}))).toBe(false);
  });
});
