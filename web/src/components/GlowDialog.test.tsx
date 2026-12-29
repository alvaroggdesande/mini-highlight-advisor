import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { GlowButton } from "./GlowDialog";
import { useProjectStore, activeAngleOf } from "../store/projectStore";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const photo = (id: string) => ({
  photo_id: id, width: 400, height: 600, quality_checks: [],
  default_whole: { palette: [{ name: "a", hex: "#111" }], coverage: [1], material: "matte" },
});
const glow = () => activeAngleOf(useProjectStore.getState())!.settings.glow;
const show = () => render(<MantineProvider><GlowButton /></MantineProvider>);
const open = () => { show(); fireEvent.click(screen.getByText("glow.add")); };

beforeEach(() => {
  useProjectStore.setState(useProjectStore.getInitialState(), true);
  useProjectStore.getState().initFromPhoto(photo("p1"));
  useProjectStore.getState().setPreview("data:x", "tok", [100, 500, 50, 250]);
});

describe("glow", () => {
  it("is one line and changes nothing until it is opened", () => {
    show();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(glow()).toBeUndefined();
  });
  it("starts in the middle of the mini", () => {
    open();
    expect(glow()).toMatchObject({ x: 150, y: 300 });
  });
  it("a tap on the picture places the light in photo pixels", () => {
    open();
    const img = screen.getByAltText("glow.picture");
    img.getBoundingClientRect = () => ({ left: 10, top: 20, width: 100, height: 200 }) as DOMRect;
    fireEvent.click(img, { clientX: 60, clientY: 70 });
    expect(glow()).toMatchObject({ x: 150, y: 200 });
  });
  it("never uses a half-typed colour, and restores the last good one", () => {
    open();
    const input = screen.getByLabelText("glow.colour");
    fireEvent.change(input, { target: { value: "#12" } });
    expect(glow()!.colour).toBe("#3cff46");
    fireEvent.blur(input);
    expect(input).toHaveValue("#3cff46");
    fireEvent.click(screen.getByLabelText("glow.torch"));
    expect(glow()!.colour).toBe("#ff7814");
  });
  it("can be removed, and does not follow to a new angle", () => {
    open();
    useProjectStore.getState().addAngle(photo("p2"));
    expect(glow()).toBeUndefined();
    useProjectStore.getState().switchAngle(0);
    expect(glow()).toBeTruthy();
    fireEvent.click(screen.getByText("glow.remove"));
    expect(glow()).toBeNull();
  });
});
