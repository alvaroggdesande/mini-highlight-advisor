import { beforeEach, expect, it } from "vitest";
import { defaultCoverage } from "../lib/roles";
import { activeBookOf, useProjectStore } from "./projectStore";
import type { PhotoResponse, SampleBook } from "../api/types";

const whole = {
  palette: [{ name: "a", hex: "#111111" }, { name: "b", hex: "#aa2222" }, { name: "c", hex: "#eebbaa" }],
  coverage: [0.5, 0.3, 0.2], material: "matte",
};
const photo: PhotoResponse = { photo_id: "p", width: 10, height: 10, quality_checks: [], default_whole: whole };
const book = () => activeBookOf(useProjectStore.getState())!;
beforeEach(() => useProjectStore.setState(useProjectStore.getInitialState(), true));

it("a new region gets thinning layers and its own copy of the whole-mini paints", () => {
  const st = useProjectStore.getState();
  st.initFromPhoto(photo);
  st.addRegion([[[0, 0], [5, 0], [5, 5]]], "Cloak");
  const r = book().drawn[0];
  expect(r.coverage).toEqual(defaultCoverage(3));
  expect(r.coverage[0]).toBeGreaterThan(r.coverage[2]);
  expect(r.palette).toEqual(whole.palette);
  st.setHexSlot(1, 0, "#00ff00");
  expect(book().whole.palette[0].hex).toBe("#111111");
});

it("defaultCoverage matches the backend's 33/27/20/13/7", () => {
  expect(defaultCoverage(5).map((c) => Math.round(c * 100))).toEqual([33, 27, 20, 13, 7]);
});

it("a sample plan fills regions and paints on load", () => {
  const sample: SampleBook = { whole: { ...whole, surface: "skin" },
    drawn: [{ ...whole, name: "Armour", rings: [[[0, 0], [5, 0], [5, 5]]] }] };
  useProjectStore.getState().initFromPhoto(photo, sample);
  expect(book().drawn[0]).toMatchObject({ name: "Armour", blank: false });
  expect(book().drawn[0].id).toBeTruthy();
  expect(book().whole.surface).toBe("skin");
});
