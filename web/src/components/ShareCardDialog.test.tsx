import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { ShareCardDialog } from "./ShareCardDialog";
import { drawCard } from "../lib/shareCard";
import { useProjectStore } from "../store/projectStore";
import * as client from "../api/client";

vi.mock("react-i18next", () => { const t = (k: string) => k; return { useTranslation: () => ({ t }) }; });
vi.mock("../lib/cutout", () => ({ photoToCanvas: async () => document.createElement("canvas") }));
vi.mock("../lib/shareCard", async (orig) => ({ ...(await orig<object>()), drawCard: vi.fn() }));

const open = () => render(<MantineProvider><ShareCardDialog onClose={() => {}} /></MantineProvider>);
const click = vi.fn();

beforeEach(() => {
  useProjectStore.setState(useProjectStore.getInitialState(), true);
  useProjectStore.getState().initFromPhoto({
    photo_id: "p1", width: 10, height: 10, quality_checks: [],
    default_whole: { palette: [{ name: "a", hex: "#111" }], coverage: [1], material: "matte" },
  });
  useProjectStore.getState().setPreview("data:x", "tok", [0, 5, 0, 5]);
  useProjectStore.setState({ projectName: "Rat Ogre" });
  vi.mocked(drawCard).mockClear(); click.mockClear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob())));
  HTMLImageElement.prototype.decode = async () => {};
  HTMLCanvasElement.prototype.toBlob = function (cb) { cb(new Blob(["x"])); };
  URL.createObjectURL = () => "blob:x"; URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(click);
});
afterEach(() => {
  vi.unstubAllGlobals(); vi.restoreAllMocks();
  delete (navigator as any).canShare; delete (navigator as any).share;
});
const phone = (share: () => Promise<void>) =>
  Object.assign(navigator, { canShare: () => true, share: vi.fn(share) });

describe("ShareCardDialog", () => {
  it("starts with the project name and redraws when the title changes", async () => {
    open();
    fireEvent.change(await screen.findByDisplayValue("Rat Ogre"), { target: { value: "Boss" } });
    expect(vi.mocked(drawCard).mock.lastCall![1].title).toBe("Boss");
  });
  it("lists the light's paints last", async () => {
    useProjectStore.getState().setPreview("data:x", "tok", [0, 5, 0, 5], "osl1");
    const step = { index: 0, label: "OSL Light", kind: "osl", zone_png: "", cumulative_png: "", exact_png: null,
                   is_last: true, paint_name: "Dead White", paint_hex: "#f3f3ee", paint_code: "70.951" };
    const steps = vi.spyOn(client, "fetchSteps")
      .mockResolvedValue({ plans: [{ name: "__osl__", roles: [], coverage: [], steps: [step] }] });
    open();
    await screen.findByTestId("share-card");
    expect(steps).toHaveBeenCalledWith("osl1", "__osl__");
    const { parts } = vi.mocked(drawCard).mock.lastCall![1];
    expect(parts).toHaveLength(2);
    expect(parts[1]).toEqual({ name: "osl.part", paints: [{ hex: "#f3f3ee", name: "Dead White", code: "70.951" }] });
  });
  it("still makes the card, and says so, when the light's paints cannot be loaded", async () => {
    useProjectStore.getState().setPreview("data:x", "tok", [0, 5, 0, 5], "osl1");
    vi.spyOn(client, "fetchSteps").mockRejectedValue(new client.TokenExpiredError());
    open();
    expect(await screen.findByText("card.no_osl")).toBeTruthy();
    expect(vi.mocked(drawCard).mock.lastCall![1].parts).toHaveLength(1);
  });
  it("downloads, and offers Share only where files can be shared", async () => {
    open();
    fireEvent.click(await screen.findByText("card.download"));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(screen.queryByText("card.share")).toBeNull();
  });
  it("does nothing when the share sheet is cancelled", async () => {
    phone(async () => { throw new DOMException("", "AbortError"); });
    open();
    fireEvent.click(await screen.findByText("card.share"));
    await waitFor(() => expect(navigator.share).toHaveBeenCalled());
    expect(click).not.toHaveBeenCalled();
    expect(screen.queryByText("card.failed")).toBeNull();
  });
  it("downloads instead when sharing fails", async () => {
    phone(async () => { throw new DOMException("", "NotAllowedError"); });
    open();
    fireEvent.click(await screen.findByText("card.share"));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
  });
  it("says so when the photo is gone from the server", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    open();
    expect(await screen.findByText("card.failed")).toBeTruthy();
  });
});
