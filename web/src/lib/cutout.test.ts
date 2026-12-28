import { afterEach, describe, expect, it, vi } from "vitest";
import { BIG_MODEL, SMALL_MODEL, hasTransparency, pickModel, scoresToMask, toTensorData } from "./cutout";

const px = (...a: number[][]) => new Uint8ClampedArray(a.flat());

describe("cutout helpers", () => {
  it("detects an already removed background", () => {
    expect(hasTransparency(px([1, 1, 1, 0], [1, 1, 1, 255]))).toBe(true);
    expect(hasTransparency(px([1, 1, 1, 255], [1, 1, 1, 255]))).toBe(false);
  });
  it("lays pixels out channel by channel", () => {
    const t = toTensorData(px([255, 0, 0, 255], [0, 255, 0, 255]), [0.5, 0.5, 0.5], [1, 1, 1]);
    expect([...t]).toEqual([0.5, -0.5, -0.5, 0.5, -0.5, -0.5]);
  });
  it("turns scores into a firm mask with a soft edge", () => {
    const m = scoresToMask([0, 0.2, 0.5, 0.8, 1]);
    expect([3, 7, 11, 15, 19].map((i) => m[i])).toEqual([0, 0, 128, 255, 255]);
  });
  it("a flat score map keeps nothing instead of dividing by zero", () => {
    expect(scoresToMask([0.3, 0.3]).every((v) => v === 0)).toBe(true);
  });
});

describe("pickModel", () => {
  afterEach(() => vi.unstubAllGlobals());
  const nav = (features: string[], userAgent = "Desktop", info = {}) => vi.stubGlobal("navigator", {
    userAgent, gpu: { requestAdapter: async () => ({ features: new Set(features), info }) } });
  it("uses the big model on a computer with a capable graphics card", async () => {
    nav(["shader-f16"]); expect(await pickModel()).toBe(BIG_MODEL);
  });
  it.each([["no 16-bit support", [], "Desktop", {}], ["a phone", ["shader-f16"], "Android Mobile", {}],
           ["software rendering", ["shader-f16"], "Desktop", { isFallbackAdapter: true }]] as const)(
    "uses the small model with %s", async (_n, f, ua, info) => {
      nav([...f], ua, info); expect(await pickModel()).toBe(SMALL_MODEL);
    });
  it("uses the small model without WebGPU", async () => {
    vi.stubGlobal("navigator", { userAgent: "Desktop" }); expect(await pickModel()).toBe(SMALL_MODEL);
  });
});
