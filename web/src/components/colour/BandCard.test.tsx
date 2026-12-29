import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { BandCard } from "./BandCard";
import type { PaintColor } from "../../api/types";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
const { owned } = vi.hoisted(() => ({ owned: { codes: new Set<string>() } }));
vi.mock("../../store/catalogStore", () => ({ useCatalogStore: (sel: any) => sel({ paints: [], ownedCodes: owned.codes }) }));
const { matchPaint } = vi.hoisted(() => ({ matchPaint: vi.fn() }));
vi.mock("../../api/client", () => ({ matchPaint, generateRamp: vi.fn() }));
const { removeBand, snapshotUndo, setPaletteSlot, setHexSlot } = vi.hoisted(() => ({ removeBand: vi.fn(), snapshotUndo: vi.fn(), setPaletteSlot: vi.fn(), setHexSlot: vi.fn() }));
vi.mock("../../store/projectStore", () => ({
  useProjectStore: (sel: any) => sel({
    setPaletteSlot, setHexSlot, setBandCount: () => {},
    removeBand, snapshotUndo,
  }),
}));

const paint = (): PaintColor => ({ name: "band", hex: "#808080", code: "AK1" });

function renderCard(over: Partial<React.ComponentProps<typeof BandCard>> = {}) {
  const props = {
    g: 0, i: 1, paint: paint(), finish: "matte", n: 4,
    palette: [paint(), paint(), paint(), paint()], role: "Base",
    coverageValue: 0.27, isAuto: false, onCoverage: () => {},
    open: true, onToggle: () => {}, onRemoved: () => {},
    ...over,
  } as React.ComponentProps<typeof BandCard>;
  return render(<MantineProvider><BandCard {...props} /></MantineProvider>);
}

describe("BandCard", () => {
  it("shows the role name", () => {
    renderCard({ role: "Midtone" });
    expect(screen.getByText("Midtone")).toBeTruthy();
  });

  it("closed, it is one line with the paint name and no controls", () => {
    const onToggle = vi.fn();
    renderCard({ open: false, onToggle, paint: { ...paint(), name: "Flat Red" } });
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByLabelText("colour.delete_band")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Flat Red/ }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("an open paint offers both the colour picker and the name search", () => {
    renderCard();
    const hex = screen.getByLabelText("colour.custom_hint");
    expect(screen.getByPlaceholderText("colour.search_paint")).toBeTruthy();
    fireEvent.focus(hex); fireEvent.blur(hex);
    expect(setHexSlot).not.toHaveBeenCalled();   // just passing through keeps the paint
    fireEvent.change(hex, { target: { value: "#123456" } });
    expect(setHexSlot).toHaveBeenCalledWith(0, 1, "#123456");
  });

  it("interior band renders a coverage slider", () => {
    renderCard({ isAuto: false });
    expect(screen.getAllByRole("slider").length).toBe(1);
  });

  it("auto (top) band renders a chip, not a slider", () => {
    renderCard({ isAuto: true, role: "Highlight", coverageValue: 0.13 });
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByText(/auto/i)).toBeTruthy();
  });

  it("remove is disabled at the 3-band floor", () => {
    renderCard({ n: 3 });
    expect((screen.getByLabelText("colour.delete_band") as HTMLButtonElement).disabled).toBe(true);
  });

  it("✕ removes its own band index (with an undo snapshot)", () => {
    renderCard({ i: 1, n: 4 });
    fireEvent.click(screen.getByLabelText("colour.delete_band"));
    expect(snapshotUndo).toHaveBeenCalled();
    expect(removeBand).toHaveBeenCalledWith(1);
  });

  it("the last layer shows its share as '· fills the rest'", () => {
    renderCard({ isAuto: true, role: "Highlight", coverageValue: 0.13 });
    expect(screen.getByText("13% · colour.auto")).toBeTruthy();
  });

  it("custom band asks the matcher with the owned collection and offers the closest paints", async () => {
    owned.codes = new Set(["70957"]);
    const flatRed = { name: "Flat Red", hex: "#a01c1c", brand: "Vallejo", code: "70957", finish: "matte" };
    matchPaint.mockResolvedValue({ tier: "close", phrase: "", name: "Flat Red", delta_e: 3, nearest: [
      { ...flatRed, delta_e: 3, owned: true },
    ] });
    renderCard({ paint: { name: "custom", hex: "#a51e1e", code: "" } });
    await waitFor(() => expect(matchPaint).toHaveBeenCalled(), { timeout: 2000 });
    expect(matchPaint.mock.calls[0][0].owned_codes).toEqual(["70957"]);
    await screen.findByText("≈ Flat Red");
    fireEvent.click(screen.getByLabelText("colour.which_paint"));
    fireEvent.click(await screen.findByText("colour.use_paint"));
    expect(setPaletteSlot).toHaveBeenCalledWith(0, 1, flatRed);
    owned.codes = new Set();
  });
});
