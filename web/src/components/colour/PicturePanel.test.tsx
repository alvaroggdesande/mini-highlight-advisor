import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { PicturePanel } from "./PicturePanel";
import { useProjectStore, activeBookOf } from "../../store/projectStore";
import * as client from "../../api/client";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string, o?: { hex?: string }) => (o?.hex ? `${k} ${o.hex}` : k) }) }));
const { photoToCanvas, pixel } = vi.hoisted(() => ({ photoToCanvas: vi.fn(), pixel: { rgba: [10, 200, 30, 255] } }));
vi.mock("../../lib/cutout", () => ({
  photoToCanvas,
  ctx2d: () => ({ drawImage: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(pixel.rgba) }) }),
}));

const store = () => useProjectStore.getState();
const hexes = (g: number) => {
  const b = activeBookOf(store())!;
  return (g ? b.drawn[g - 1] : b.whole).palette.map((p) => p.hex);
};
const canvas = () => Object.assign(document.createElement("canvas"), { width: 100, height: 100 });
const ui = (picture: any = { canvas: canvas(), colours: ["#aa0000", "#00aa00"] }, onPicture = vi.fn()) => {
  render(<MantineProvider><PicturePanel picture={picture} onPicture={onPicture} regionName="Cloak" /></MantineProvider>);
  return onPicture;
};
const answer = (hex: string) => ({ palettes: { region: [{ name: "x", hex }, { name: "y", hex }, { name: "z", hex }] } });

beforeEach(() => {
  vi.restoreAllMocks();
  useProjectStore.setState(useProjectStore.getInitialState(), true);
  store().initFromPhoto({
    photo_id: "p1", width: 10, height: 10, quality_checks: [],
    default_whole: { palette: [{ name: "a", hex: "#111" }, { name: "b", hex: "#aaa" }, { name: "c", hex: "#eee" }], coverage: [0.5, 0.3, 0.2], material: "matte" },
  });
  store().addRegion([[[1, 1], [2, 2], [3, 1]]], "Cloak");   // selects 1
});

describe("PicturePanel", () => {
  it("a swatch colours only the selected region, and can be undone", async () => {
    const spy = vi.spyOn(client, "generateScheme").mockResolvedValue(answer("#aa0000") as any);
    const old = hexes(1);
    ui();
    fireEvent.click(screen.getByLabelText("picture.use #aa0000"));
    await waitFor(() => expect(hexes(1)).toEqual(["#aa0000", "#aa0000", "#aa0000"]));
    expect(hexes(0)).toEqual(["#111", "#aaa", "#eee"]);
    expect(spy.mock.calls[0][0]).toMatchObject({ anchor_hex: "#aa0000", specs: [{ n_bands: 3, is_anchor: true }] });
    act(() => store().undo());
    expect(hexes(1)).toEqual(old);
  });

  it("tapping the picture uses that colour and shows it as a swatch", async () => {
    const spy = vi.spyOn(client, "generateScheme").mockResolvedValue(answer("#0ac81e") as any);
    ui();
    fireEvent.click(screen.getByTestId("picture"));
    expect(screen.getByLabelText("picture.use #0ac81e").getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(spy.mock.calls[0][0].anchor_hex).toBe("#0ac81e"));
  });

  it("the last tap wins, even when an earlier answer comes later", async () => {
    const waiting: ((v: any) => void)[] = [];
    vi.spyOn(client, "generateScheme").mockImplementation(() => new Promise((r) => { waiting.push(r); }));
    ui();
    fireEvent.click(screen.getByLabelText("picture.use #aa0000"));
    fireEvent.click(screen.getByLabelText("picture.use #00aa00"));
    await act(async () => { waiting[1](answer("#00aa00")); });
    await act(async () => { waiting[0](answer("#aa0000")); });
    expect(hexes(1)[0]).toBe("#00aa00");
  });

  it("drops the answer when its region was deleted meanwhile", async () => {
    let done: (v: any) => void = () => {};
    vi.spyOn(client, "generateScheme").mockImplementation(() => new Promise((r) => { done = r; }));
    ui();
    fireEvent.click(screen.getByLabelText("picture.use #aa0000"));
    act(() => store().removeRegion(1));
    await act(async () => { done(answer("#aa0000")); });
    expect(hexes(0)).toEqual(["#111", "#aaa", "#eee"]);
  });

  it("says so when the file is not a picture", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    photoToCanvas.mockRejectedValue(new Error("bad"));
    const onPicture = ui(null);
    fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], "x.txt")] } });
    expect(await screen.findByText("picture.unreadable")).toBeTruthy();
    expect(onPicture).not.toHaveBeenCalled();
  });
});
