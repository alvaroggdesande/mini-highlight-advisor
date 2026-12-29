import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { firstLanguage, rememberLanguage } from "./language";

const browser = (lang: string) => vi.spyOn(navigator, "language", "get").mockReturnValue(lang);
beforeEach(() => { localStorage.clear(); window.history.replaceState(null, "", "/"); });
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); window.history.replaceState(null, "", "/"); });

it("follows the browser on a first visit", () => {
  browser("es-MX"); expect(firstLanguage()).toBe("es");
  browser("de-DE"); expect(firstLanguage()).toBe("en");
});

it("remembers the painter's choice", () => {
  browser("es-ES"); rememberLanguage("en");
  expect(firstLanguage()).toBe("en");
});

it("takes the landing page's language once, keeping the rest of the address", () => {
  browser("en-US"); rememberLanguage("en");
  window.history.replaceState(null, "", "/?lang=es&x=1#top");
  expect(firstLanguage()).toBe("es");
  expect(window.location.search + window.location.hash).toBe("?x=1#top");
});

it("ignores a language it does not have", () => {
  browser("en-US"); window.history.replaceState(null, "", "/?lang=fr");
  expect(firstLanguage()).toBe("en");
});
