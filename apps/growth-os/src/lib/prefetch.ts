/**
 * True for requests that merely pre-load a URL rather than a person actually visiting it:
 * Next.js router prefetches/RSC fetches, browser speculation rules and prerendering.
 * Endpoints with side effects (e.g. creating a demo account) must ignore these.
 */
export function isPrefetch(h: Headers): boolean {
  const purpose = `${h.get("purpose") ?? ""} ${h.get("sec-purpose") ?? ""} ${h.get("x-purpose") ?? ""} ${h.get("x-moz") ?? ""}`.toLowerCase();
  return h.has("next-router-prefetch") || h.get("rsc") === "1" || purpose.includes("prefetch") || purpose.includes("prerender");
}
