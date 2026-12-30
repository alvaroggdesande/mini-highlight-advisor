import { beforeEach, expect, it } from "vitest";
import { activeBookOf, anchorIndexOf, useProjectStore } from "./projectStore";

const photo = (id: string) => ({
  photo_id: id, width: 10, height: 10, quality_checks: [],
  default_whole: { palette: [{ name: "red", hex: "#ff0000" }], coverage: [1], material: "matte" },
});
const st = () => useProjectStore.getState();
const book = () => activeBookOf(st())!;
beforeEach(() => useProjectStore.setState(useProjectStore.getInitialState(), true));

it("a new angle keeps the parts and their paints, without the old outlines", () => {
  st().initFromPhoto(photo("p1") as any);
  st().setPaletteAt(0, [{ name: "skin", hex: "#aa8866" }]);
  st().addRegion([[[0, 0], [1, 0], [1, 1]]], "Clothes");
  st().setPaletteAt(1, [{ name: "green", hex: "#00ff00" }]);
  st().setAnchor(book().drawn[0].id);
  const oldId = book().drawn[0].id;

  st().addAngle(photo("p2") as any);
  expect(book().whole.palette[0].name).toBe("skin");
  expect(book().drawn).toMatchObject([{ name: "Clothes", rings: [], palette: [{ name: "green" }] }]);
  expect(book().drawn[0].id).not.toBe(oldId);
  expect(anchorIndexOf(book())).toBe(1);

  // The two photos are separate from here on.
  st().setPaletteAt(1, [{ name: "blue", hex: "#0000ff" }]);
  st().switchAngle(0);
  expect(book().drawn[0].palette[0].name).toBe("green");
  expect(book().drawn[0].rings).toHaveLength(1);
});
