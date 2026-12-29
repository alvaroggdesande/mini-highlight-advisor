import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { beforeEach, expect, it, vi } from "vitest";
import { RegionDialog } from "./RegionDialog";
import { useProjectStore } from "../store/projectStore";
import * as cutout from "../lib/cutout";
import * as regionMask from "../lib/regionMask";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("../lib/cutout");
vi.mock("../lib/regionMask");

const canvas = () => Object.assign(document.createElement("canvas"), { width: 100, height: 100 });
const ctx = { drawImage: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() };
const OLD = [[[1, 1], [5, 1], [5, 5]]], NEW = [[[0, 0], [9, 0], [9, 9]]];
const book = () => useProjectStore.getState().angles[0].book;
const button = (name: string) => screen.getByText(name).closest("button")!;

// jsdom has no PointerEvent, so without this every pointerId is undefined.
class FakePointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 0; }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

function drag(c: HTMLElement, pointerId = 1) {
  fireEvent.pointerDown(c, { button: 0, pointerId });
  fireEvent.pointerMove(c, { pointerId });
  fireEvent.pointerUp(c, { pointerId });
}
async function open(regionId?: string) {
  const onClose = vi.fn();
  render(<MantineProvider><RegionDialog regionId={regionId} onClose={onClose} /></MantineProvider>);
  return { onClose, c: await screen.findByTestId("region-canvas") };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(cutout.photoToCanvas).mockImplementation(async () => canvas());
  vi.mocked(cutout.copyCanvas).mockImplementation(canvas);
  vi.mocked(cutout.ctx2d).mockReturnValue(ctx as any);
  vi.mocked(regionMask.ringsToMask).mockImplementation(canvas);
  vi.mocked(regionMask.canvasToRings).mockReturnValue(NEW);
  vi.mocked(regionMask.isTinyLoop).mockReturnValue(false);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => new Blob() })));
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
  useProjectStore.setState(useProjectStore.getInitialState(), true);
  useProjectStore.getState().initFromPhoto({ photo_id: "p", width: 10, height: 10, quality_checks: [],
    default_whole: { palette: [{ name: "a", hex: "#000" }], coverage: [1], material: "matte" } });
  useProjectStore.getState().addRegion(OLD, "Cloak");
});

it("a new region is added with its name once something is drawn", async () => {
  const { c, onClose } = await open();
  expect(button("region.add")).toBeDisabled();
  drag(c);
  fireEvent.change(screen.getByLabelText("region.name"), { target: { value: "Sword" } });
  fireEvent.click(button("region.add"));
  expect(book().drawn[1]).toMatchObject({ name: "Sword", rings: NEW });
  expect(onClose).toHaveBeenCalledOnce();
});

it("a slip of a loop is ignored", async () => {
  vi.mocked(regionMask.isTinyLoop).mockReturnValue(true);
  const { c } = await open();
  drag(c);
  expect(button("cutout.undo")).toBeDisabled();
  expect(button("region.add")).toBeDisabled();
});

it("saving a correction changes only the outline", async () => {
  const before = book().drawn[0];
  const { c } = await open(before.id);
  drag(c);
  fireEvent.click(button("region.save"));
  expect(book().drawn).toEqual([{ ...before, rings: NEW }]);
});

it("undoing everything and saving leaves the outline exactly as it was", async () => {
  const before = book().drawn[0];
  const { c } = await open(before.id);
  drag(c);
  fireEvent.click(button("cutout.undo"));
  fireEvent.click(button("region.save"));
  expect(book().drawn[0].rings).toBe(before.rings);
});

it("cancel throws the correction away", async () => {
  const { c, onClose } = await open(book().drawn[0].id);
  drag(c);
  fireEvent.click(button("region.cancel"));
  expect(book().drawn[0].rings).toBe(OLD);
  expect(onClose).toHaveBeenCalledOnce();
});

it("a fully erased region cannot be saved", async () => {
  vi.mocked(regionMask.canvasToRings).mockReturnValue([]);
  const { c } = await open(book().drawn[0].id);
  drag(c);
  expect(button("region.save")).toBeDisabled();
});

it("a second finger neither draws nor ends the stroke", async () => {
  const { c } = await open();
  fireEvent.pointerDown(c, { button: 0, pointerId: 1 });
  drag(c, 2);
  expect(regionMask.fillLoop).not.toHaveBeenCalled();
  fireEvent.pointerUp(c, { pointerId: 1 });
  expect(regionMask.fillLoop).toHaveBeenCalledOnce();
});

it("says so when the photo cannot be opened", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404 })));
  render(<MantineProvider><RegionDialog onClose={() => {}} /></MantineProvider>);
  await waitFor(() => expect(screen.getByText("region.photo_failed")).toBeTruthy());
});
