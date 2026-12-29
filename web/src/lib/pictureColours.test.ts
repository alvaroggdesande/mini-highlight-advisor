import { describe, it, expect } from "vitest";
import { mainColours, patchColour } from "./pictureColours";

/** Pixels from [r, g, b, count, alpha?] blocks. */
const pixels = (...blocks: number[][]) => new Uint8ClampedArray(
  blocks.flatMap(([r, g, b, n, a = 255]) => Array.from({ length: n }, () => [r, g, b, a]).flat()));

describe("mainColours", () => {
  it("finds the colours of flat artwork", () => {
    const found = mainColours(pixels([245, 91, 80, 500], [88, 51, 36, 300], [220, 162, 69, 200]));
    expect(found).toHaveLength(3);
    expect(found).toEqual(expect.arrayContaining(["#f55b50", "#583324", "#dca245"]));
  });
  it("counts the lit and shaded parts of one cloak as one colour", () => {
    expect(mainColours(pixels([170, 30, 30, 300], [140, 22, 22, 300], [30, 60, 170, 300]))).toHaveLength(2);
  });
  it("keeps small glowing eyes, but not noise", () => {
    const found = mainColours(pixels([40, 40, 44, 9900], [255, 180, 0, 90], [0, 255, 255, 5]));
    expect(found).toContain("#ffb400");
    expect(found).not.toContain("#00ffff");
  });
  it("ignores see-through pixels, and an empty picture gives nothing", () => {
    expect(mainColours(pixels([0, 255, 0, 500, 0], [200, 30, 30, 50]))).toEqual(["#c81e1e"]);
    expect(mainColours(pixels([0, 255, 0, 50, 0]))).toEqual([]);
  });
  it("never returns more than asked", () => {
    const many = Array.from({ length: 30 }, (_, i) => [(i * 83) % 256, (i * 151) % 256, (i * 37) % 256, 40]);
    expect(mainColours(pixels(...many)).length).toBeLessThanOrEqual(6);
  });
});

describe("patchColour", () => {
  it("averages the patch and skips see-through pixels", () => {
    expect(patchColour(pixels([100, 0, 0, 2], [200, 0, 0, 2], [0, 255, 0, 5, 0]))).toBe("#960000");
    expect(patchColour(pixels([1, 2, 3, 4, 0]))).toBeNull();
  });
});
