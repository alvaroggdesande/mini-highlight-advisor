import { act, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { useProjectStore } from "./store/projectStore";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("./hooks/useAnalyze", () => ({ useAnalyze: () => {} }));
vi.mock("./store/catalogStore", () => ({
  useCatalogStore: (sel: any) => sel({ fetch: () => {}, loadCollection: () => {}, status: "idle" }) }));
vi.mock("./components/ProjectLibrary", () => ({ ProjectLibrary: () => null }));
vi.mock("./components/LanguageSelector", () => ({ LanguageSelector: () => null }));
vi.mock("./components/PhotoUploader", () => ({ PhotoUploader: () => null }));
vi.mock("./components/AngleBar", () => ({ AngleBar: () => null }));
vi.mock("./components/StudioPanel", () => ({ StudioPanel: () => <div>studio-body</div> }));
vi.mock("./components/PaintTab", () => ({ PaintTab: () => <div>paint-body</div> }));
vi.mock("./components/PaintsTab", () => ({ PaintsTab: () => <div>paints-body</div> }));
vi.mock("./components/AnglesTab", () => ({ AnglesTab: () => <div>angles-body</div> }));

beforeEach(() => useProjectStore.setState(useProjectStore.getInitialState(), true));

it("does not build the catalogue or the angle gallery until their tab is opened", () => {
  act(() => useProjectStore.getState().initFromPhoto({ photo_id: "p", width: 1, height: 1, quality_checks: [],
    default_whole: { palette: [{ name: "a", hex: "#000000" }], coverage: [1], material: "matte" } }));
  render(<MantineProvider><App /></MantineProvider>);
  expect(screen.getByText("studio-body")).toBeTruthy();
  expect(screen.getByText("paint-body")).toBeTruthy();
  expect(screen.queryByText("paints-body")).toBeNull();
  expect(screen.queryByText("angles-body")).toBeNull();
});
