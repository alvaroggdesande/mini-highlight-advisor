import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { ColoursStep } from "./ColoursStep";
import { useProjectStore, activeBookOf } from "../../store/projectStore";
import { useCatalogStore } from "../../store/catalogStore";
import * as client from "../../api/client";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("./RampEditor", async () => {
  const { useState } = await import("react");
  const { useProjectStore: store, activeBookOf: book } = await import("../../store/projectStore");
  // Keeps the region it was mounted with, so a missing remount on region change is visible.
  return { RampEditor: () => { const [g] = useState(() => book(store.getState())!.selected); return <div>ramp-{g}</div>; } };
});

const store = () => useProjectStore.getState();
const book = () => activeBookOf(store())!;
const ui = () => render(<MantineProvider><ColoursStep /></MantineProvider>);
const row = (i: number) => screen.getByTestId(`colours-${i}`);
const pick = async (item: string) => {
  fireEvent.click(screen.getByText(/studio.get_colours/));
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};

beforeEach(() => {
  useProjectStore.setState(useProjectStore.getInitialState(), true);
  store().initFromPhoto({
    photo_id: "p1", width: 10, height: 10, quality_checks: [],
    default_whole: {
      palette: [{ name: "a", hex: "#111111", code: "1" }, { name: "b", hex: "#aaaaaa", code: "2" }, { name: "c", hex: "#eeeeee", code: "3" }],
      coverage: [0.5, 0.3, 0.2], material: "matte",
    },
  });
  store().addRegion([[[1, 1], [2, 2], [3, 1]]], "Cloak");   // selects 1
  useCatalogStore.setState({ paints: [], status: "ready" });
  vi.spyOn(client, "listRecipes").mockResolvedValue({ recipes: [] });
});

describe("ColoursStep", () => {
  it("starts with one row of swatches per region and no layer controls", () => {
    ui();
    expect(within(row(0)).getByTitle("a")).toBeTruthy();
    expect(row(1).textContent).toContain("Cloak");
    expect(screen.queryByText("roles.shadow")).toBeNull();
    expect(screen.queryByText("colour.add_band")).toBeNull();
  });

  it("a row opens its own layers, selects the region, and closes again", () => {
    ui();
    fireEvent.click(row(0));
    expect(book().selected).toBe(0);
    expect(screen.getByText("roles.shadow")).toBeTruthy();
    fireEvent.click(row(1));
    expect(book().selected).toBe(1);
    expect(row(0).getAttribute("aria-expanded")).toBe("false");
    expect(row(1).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(row(1));
    expect(screen.queryByText("roles.shadow")).toBeNull();
  });

  it("opens one layer at a time", () => {
    ui();
    fireEvent.click(row(0));
    fireEvent.click(screen.getByText("roles.shadow"));
    fireEvent.click(screen.getByText("roles.base"));
    expect(screen.getAllByRole("slider")).toHaveLength(1);
  });

  it("the last layer fills whatever the others leave", () => {
    ui();
    fireEvent.click(row(0));
    fireEvent.click(screen.getByText("roles.shadow"));
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    const cov = book().whole.coverage;
    expect(cov[0]).toBeCloseTo(0.51);
    expect(cov[2]).toBeCloseTo(0.19);
  });

  it("adding and deleting a layer can be undone", () => {
    ui();
    fireEvent.click(row(0));
    expect(screen.queryByLabelText("colour.undo")).toBeNull();
    fireEvent.click(screen.getByText("colour.add_band"));
    expect(book().whole.palette).toHaveLength(4);
    fireEvent.click(screen.getByText("roles.shadow"));
    fireEvent.click(screen.getByLabelText("colour.delete_band"));
    expect(book().whole.palette).toHaveLength(3);
    fireEvent.click(screen.getByLabelText("colour.undo"));
    expect(book().whole.palette).toHaveLength(4);
  });

  it("the last layer can be deleted too, and the one below then fills the rest", () => {
    ui();
    fireEvent.click(row(0));
    fireEvent.click(screen.getByText("colour.add_band"));   // opens the new last layer
    fireEvent.click(screen.getByLabelText("colour.delete_band"));
    const { palette, coverage } = book().whole;
    expect(palette.map((p) => p.hex)).toEqual(["#111111", "#aaaaaa", "#eeeeee"]);
    expect(coverage.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    fireEvent.click(screen.getByText("roles.highlight"));
    expect(screen.getByText(/colour.auto/)).toBeTruthy();
  });

  it("stops at seven layers", () => {
    ui();
    fireEvent.click(row(0));
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByText("colour.add_band"));
    expect(book().whole.palette).toHaveLength(7);
    expect(screen.getByText("colour.add_band").closest("button")).toBeDisabled();
  });

  it("'Get colours' opens one way at a time, and the open one follows the region", async () => {
    ui();
    await pick("studio.from_main");
    expect(screen.getByText("colour.generate")).toBeTruthy();
    await pick("studio.from_one");
    expect(screen.queryByText("colour.generate")).toBeNull();
    expect(screen.getByText("ramp-1")).toBeTruthy();
    fireEvent.click(row(0));
    expect(screen.getByText("ramp-0")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("paint.close"));
    expect(screen.queryByTestId("colour-source")).toBeNull();
  });

  it("marks a backwards ramp on the closed row and sorts it in one click", () => {
    store().setHexSlot(0, 2, "#000000");
    ui();
    expect(within(row(0)).getByLabelText("layers.out_of_order")).toBeTruthy();
    fireEvent.click(row(0));
    fireEvent.click(screen.getByText("layers.sort"));
    expect(book().whole.palette.map((p) => p.hex)).toEqual(["#000000", "#111111", "#aaaaaa"]);
    expect(screen.queryByText("layers.out_of_order")).toBeNull();
  });
});
