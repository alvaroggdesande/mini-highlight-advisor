import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { PaintAlong, type PaintAlongProps } from "./PaintAlong";
import type { RegionPlanDto } from "../api/types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: object) => (o ? `${k} ${Object.values(o).join("/")}` : k) }),
}));
vi.mock("../store/catalogStore", () => ({ useCatalogStore: (sel: any) => sel({ ownedCodes: new Set() }) }));

const step = (index: number, is_last: boolean) => ({
  index, label: ["Shadow", "Base", "Highlight"][index], kind: "band",
  zone_png: `zone${index}`, cumulative_png: `after${index}`, exact_png: is_last ? null : `final${index}`,
  is_last, paint_name: `Paint ${index}`, paint_hex: "#112233", paint_code: `70.00${index}`,
});
const plan: RegionPlanDto = {
  name: "Cloak", roles: [], coverage: [], steps: [step(0, false), step(1, false), step(2, true)],
};

function show(over: Partial<PaintAlongProps> = {}) {
  const props: PaintAlongProps = {
    photoId: "p1", parts: ["Cloak", "Blade"], active: "Cloak", partName: (n) => n, plan, error: null,
    onSelectPart: vi.fn(), onRetry: vi.fn(), onClose: vi.fn(), ...over,
  };
  const view = render(<MantineProvider><PaintAlong {...props} /></MantineProvider>);
  return { ...props, ...view };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const src = () => screen.getByRole("img").getAttribute("src");

beforeEach(() => localStorage.clear());
afterEach(() => { delete (navigator as any).wakeLock; });

describe("PaintAlong", () => {
  it("shows one step at a time and moves through them", () => {
    show();
    expect(src()).toBe("zone0");
    expect(screen.getByText(/Paint 0/)).toBeTruthy();
    expect(screen.queryByText(/Paint 1/)).toBeNull();
    click("paint.next");
    expect(src()).toBe("zone1");
    click("paint.back");
    expect(src()).toBe("zone0");
  });

  it("switches picture, and goes back to where-to-paint on the next step", () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "paint.view_after" }));
    expect(src()).toBe("after0");
    click("paint.next");
    expect(src()).toBe("zone1");
  });

  it("has no final view on the last step", () => {
    localStorage.setItem("paintAlong:p1:Cloak", "2");
    show();
    expect(screen.queryByRole("radio", { name: "paint.view_final" })).toBeNull();
  });

  it("reopens at the step you left", () => {
    const { unmount } = show();
    click("paint.next");
    unmount();
    show();
    expect(src()).toBe("zone1");
  });

  it("copes with a saved step past the end", () => {
    localStorage.setItem("paintAlong:p1:Cloak", "9");
    show();
    expect(src()).toBe("zone2");
  });

  it("goes on to the next part, and a finished part starts over", () => {
    localStorage.setItem("paintAlong:p1:Cloak", "2");
    const { onSelectPart, onClose } = show();
    click("paint.next_part Blade");
    expect(onSelectPart).toHaveBeenCalledWith("Blade");
    expect(onClose).not.toHaveBeenCalled();
    expect(localStorage.getItem("paintAlong:p1:Cloak")).toBe("0");
  });

  it("closes after the last part", () => {
    localStorage.setItem("paintAlong:p1:Cloak", "2");
    const { onClose } = show({ parts: ["Cloak"] });
    click("paint.finish");
    expect(onClose).toHaveBeenCalled();
  });

  it("offers a retry when the part fails to load", () => {
    show({ plan: undefined, error: "boom" });
    expect(screen.getByText("errors.steps")).toBeTruthy();
  });

  it("keeps the screen on, and lets go when closed", async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release });
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
    const { unmount } = show();
    await waitFor(() => expect(request).toHaveBeenCalledWith("screen"));
    await Promise.resolve();
    unmount();
    expect(release).toHaveBeenCalled();
  });
});
