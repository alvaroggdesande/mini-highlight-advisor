import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { beforeEach, expect, it, vi } from "vitest";
import { CutoutDialog } from "./CutoutDialog";
import * as cutout from "../lib/cutout";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("../lib/cutout");

const photo = new Blob(["photo"]);
const png = new Blob(["png"]);
const canvas = () => Object.assign(document.createElement("canvas"), { width: 100, height: 100 });
const ctx = { drawImage: vi.fn(), fillRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() };
const show = () => {
  const onDone = vi.fn(), onCancel = vi.fn();
  render(<MantineProvider><CutoutDialog photo={photo} onDone={onDone} onCancel={onCancel} /></MantineProvider>);
  return { onDone, onCancel };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(cutout.photoToCanvas).mockImplementation(async () => canvas());
  vi.mocked(cutout.findMini).mockImplementation(async () => canvas());
  vi.mocked(cutout.copyCanvas).mockImplementation(canvas);
  vi.mocked(cutout.ctx2d).mockReturnValue(ctx as any);
  vi.mocked(cutout.applyMask).mockResolvedValue(png);
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
});

it("hands back the cut-out when confirmed", async () => {
  const { onDone } = show();
  fireEvent.click(await screen.findByText("cutout.use"));
  await waitFor(() => expect(onDone).toHaveBeenCalledWith(png));
});

it("a brush stroke can be undone", async () => {
  show();
  const c = await screen.findByTestId("cutout-canvas");
  const undo = screen.getByText("cutout.undo").closest("button")!;
  expect(undo).toBeDisabled();
  fireEvent.pointerDown(c, { button: 0 });
  expect(ctx.stroke).toHaveBeenCalled();
  expect(undo).not.toBeDisabled();
  fireEvent.click(undo);
  expect(undo).toBeDisabled();
});

it("falls back to the plain photo when no model can run", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.mocked(cutout.findMini).mockRejectedValue(new Error("no gpu"));
  const { onDone } = show();
  await waitFor(() => expect(onDone).toHaveBeenCalledWith(photo));
});
