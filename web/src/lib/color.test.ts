import { describe, expect, it } from "vitest";
import { paletteHasValidHexes, validHex } from "./color";

describe("color helpers", () => {
  it("normalizes valid css hex colors", () => {
    expect(validHex("#ABC")).toBe("#aabbcc");
    expect(validHex("112233")).toBe("#112233");
  });

  it("rejects blank and incomplete colors", () => {
    expect(validHex("")).toBeNull();
    expect(validHex("#12")).toBeNull();
    expect(validHex("#zzzzzz")).toBeNull();
  });

  it("detects invalid palette entries", () => {
    expect(paletteHasValidHexes([{ name: "a", hex: "#111111" }, { name: "b", hex: "" }])).toBe(false);
  });
});
describe("ramp order", () => {
  const p = (...hexes: string[]) => hexes.map((hex) => ({ name: hex, hex }));
  it("flags a layer darker than the one below and sorts it back", async () => {
    const { isRampOutOfOrder, sortDarkToLight } = await import("./color");
    const bad = p("#2c2421", "#20462D", "#339A46", "#9aba40", "#73B243");
    expect(isRampOutOfOrder(bad)).toBe(true);
    expect(isRampOutOfOrder(sortDarkToLight(bad))).toBe(false);
  });
  it("accepts dark-to-light and equal steps", async () => {
    const { isRampOutOfOrder } = await import("./color");
    expect(isRampOutOfOrder(p("#111111", "#777777", "#777777", "#eeeeee"))).toBe(false);
  });
  it("lightness spans black to white", async () => {
    const { lightness } = await import("./color");
    expect(lightness("#000000")).toBeCloseTo(0);
    expect(lightness("#ffffff")).toBeCloseTo(100, 0);
  });
});
