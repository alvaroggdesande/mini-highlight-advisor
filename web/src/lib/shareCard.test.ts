import { describe, it, expect } from "vitest";
import { cardFileName, cardParts, FOOTER_Y, layoutCard } from "./shareCard";
import type { CardPart } from "./shareCard";
import type { Book } from "../store/projectStore";

const t = ((k: string) => k) as any;
const measure = (s: string, px: number) => s.length * px * 0.5;
const parts = (n: number, paints = 5): CardPart[] => Array.from({ length: n }, (_, i) => ({
  name: `Part ${i}`, paints: Array.from({ length: paints }, () => ({ hex: "#111111", name: "Burnt Red", code: "70.814" })),
}));
const region = (over: object) => ({
  id: "r", name: "Fur", rings: [[[0, 0], [1, 0], [1, 1]]], coverage: [1], material: "matte", blank: false,
  palette: [{ name: "Black", hex: "#000", code: "70.950" }], ...over,
});
const book = (drawn: object[], surface?: string) => ({
  whole: { palette: [{ name: "custom", hex: "#a51e1e", code: "" }], coverage: [1], material: "matte", surface },
  drawn, selected: 0, schemes: [],
}) as unknown as Book;

describe("cardParts", () => {
  it("lists the visible parts only", () => {
    const out = cardParts(book([region({}), region({ name: "Hidden", blank: true }), region({ name: "Empty", rings: [] })]), t);
    expect(out.map((p) => p.name)).toEqual(["region.whole_mini", "Fur"]);
  });
  it("calls the whole mini by its surface when one is set", () => {
    expect(cardParts(book([], "skin"), t)[0].name).toBe("surfaces.skin");
    expect(cardParts(book([], "other"), t)[0].name).toBe("region.whole_mini");
  });
  it("names a custom colour by its hex and does not repeat a code equal to the name", () => {
    expect(cardParts(book([]), t)[0].paints[0]).toEqual({ hex: "#a51e1e", name: "#A51E1E", code: "" });
    const citadel = region({ palette: [{ name: "Abaddon Black", hex: "#000", code: "Abaddon Black" }] });
    expect(cardParts(book([citadel]), t)[1].paints[0].code).toBe("");
  });
});

describe("layoutCard", () => {
  it("never runs into the footer or loses the photos, whatever the mini's shape and regions", () => {
    for (const aspect of [0.3, 0.6, 0.9, 1.5, 3]) for (const n of [1, 2, 3, 4, 6, 9, 12, 30]) for (const paints of [2, 5, 9]) {
      for (const title of ["", "Rat Ogre"]) {
        const l = layoutCard({ title, aspect, parts: parts(n, paints) }, measure);
        const at = JSON.stringify({ aspect, n, paints, title });
        expect(l.listBottom, at).toBeLessThan(FOOTER_Y);
        expect(l.photoH, at).toBeGreaterThanOrEqual(Math.min(488 / aspect, 440) - 0.01);
        expect(l.listY, at).toBeGreaterThanOrEqual(l.photoY + l.photoH);
        expect(l.shown + l.hidden, at).toBe(n);
      }
    }
  });
  it("uses bigger text when there are few parts", () => {
    const size = (n: number) => layoutCard({ title: "x", aspect: 0.9, parts: parts(n) }, measure).scale;
    expect(size(1)).toBeGreaterThan(size(6));
  });
  it("uses two columns rather than cutting a long paint name", () => {
    const six = parts(6);
    six[2].paints[1].name = "German Camouflage Black Brown";
    expect(layoutCard({ title: "x", aspect: 0.9, parts: six }, measure)).toMatchObject({ mode: "names", cols: 2 });
    six[2].paints[1].name = "x".repeat(200);
    expect(layoutCard({ title: "x", aspect: 0.9, parts: six }, measure)).toMatchObject({ mode: "names", cols: 3 });
  });
  it("falls back to colour strips, then counts the parts that do not fit", () => {
    const crowded = layoutCard({ title: "x", aspect: 0.9, parts: parts(12, 7) }, measure);
    expect([crowded.mode, crowded.hidden]).toEqual(["strips", 0]);
    expect(layoutCard({ title: "x", aspect: 0.9, parts: parts(40, 7) }, measure).hidden).toBeGreaterThan(0);
  });
});

it("makes a safe file name, also from an empty or accented title", () => {
  expect(cardFileName("Rat Ogre / Señor #1")).toBe("rat-ogre-señor-1-highlight-plan.png");
  expect(cardFileName("  ")).toBe("mini-highlight-plan.png");
});
