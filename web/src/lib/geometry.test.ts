import { describe, it, expect } from "vitest";
import { decimate, regionLabel, REGION_EMOJIS } from "./geometry";

describe("geometry", () => {
  it("decimate drops collinear points but keeps endpoints and corners", () => {
    const line: [number, number][] = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 3]];
    const out = decimate(line, 0.5);
    expect(out).toContainEqual([0, 0]);
    expect(out).toContainEqual([3, 0]);
    expect(out).toContainEqual([3, 3]);
    expect(out.length).toBeLessThan(line.length);
  });

  it("regionLabel prefixes the region emoji cycling by index", () => {
    expect(regionLabel(1, "helmet")).toBe(`${REGION_EMOJIS[0]} helmet`);
  });
});
