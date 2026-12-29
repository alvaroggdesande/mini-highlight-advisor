import { act, render, screen, fireEvent } from "@testing-library/react";
import { it, expect, vi, beforeEach } from "vitest";
import { MantineProvider } from "@mantine/core";
import { PaintInventory } from "./PaintInventory";
import { useCatalogStore } from "../store/catalogStore";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => {
    if (o) return `${k}:${JSON.stringify(o)}`;
    return k;
  }}),
}));

const fakePaint = (code: string, name = `Paint ${code}`, range = "Base") => ({
  name, hex: "#aabbcc", code, finish: "matte", paint_range: range, brand: "Citadel",
});

function seedCatalog(codes: string[], ownedCodes: string[] = []) {
  useCatalogStore.setState({
    paints: codes.map((c) => fakePaint(c)),
    status: "ready",
    ownedCodes: new Set(ownedCodes),
  });
}

beforeEach(() => {
  useCatalogStore.setState({ paints: [], status: "idle", ownedCodes: new Set() });
  vi.restoreAllMocks();
});

it("renders a row for each paint in the catalog", () => {
  seedCatalog(["C1", "C2", "C3"]);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getByText("Paint C1")).toBeInTheDocument();
  expect(screen.getByText("Paint C2")).toBeInTheDocument();
  expect(screen.getByText("Paint C3")).toBeInTheDocument();
});

it("owned paints have their checkbox checked", () => {
  seedCatalog(["C1", "C2"], ["C1"]);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  const checkboxes = screen.getAllByRole("checkbox");
  expect(checkboxes[0]).toBeChecked();
  expect(checkboxes[1]).not.toBeChecked();
});

it("clicking an unchecked row calls toggleOwned", async () => {
  seedCatalog(["C1"], []);
  const toggleSpy = vi.fn().mockResolvedValue(undefined);
  useCatalogStore.setState({ toggleOwned: toggleSpy } as any);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(toggleSpy).toHaveBeenCalledWith("C1");
});

it("clicking an owned row calls toggleOwned to unmark it", async () => {
  seedCatalog(["C1"], ["C1"]);
  const toggleSpy = vi.fn().mockResolvedValue(undefined);
  useCatalogStore.setState({ toggleOwned: toggleSpy } as any);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  fireEvent.click(screen.getByRole("checkbox"));
  expect(toggleSpy).toHaveBeenCalledWith("C1");
});

it("search filters catalog rows by name", () => {
  seedCatalog(["C1", "C2"], []);
  useCatalogStore.setState({
    paints: [fakePaint("C1", "Abaddon Black"), fakePaint("C2", "White Scar")],
    status: "ready",
  });
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  const search = screen.getByRole("searchbox");
  fireEvent.change(search, { target: { value: "black" } });
  expect(screen.getByText("Abaddon Black")).toBeInTheDocument();
  expect(screen.queryByText("White Scar")).not.toBeInTheDocument();
});

it("search filters by code", () => {
  seedCatalog([], []);
  useCatalogStore.setState({
    paints: [fakePaint("C1", "Paint A"), fakePaint("C2", "Paint B")],
    status: "ready",
  });
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "C2" } });
  expect(screen.queryByText("Paint A")).not.toBeInTheDocument();
  expect(screen.getByText("Paint B")).toBeInTheDocument();
});

it("shows the brand on each row", () => {
  seedCatalog(["C1"], []);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getByText("Citadel")).toBeInTheDocument();
});

it("search filters by brand", () => {
  seedCatalog([], []);
  useCatalogStore.setState({
    paints: [fakePaint("C1", "Paint A"), { ...fakePaint("V1", "Paint B"), brand: "Vallejo" }],
    status: "ready",
  });
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "vallejo" } });
  expect(screen.queryByText("Paint A")).not.toBeInTheDocument();
  expect(screen.getByText("Paint B")).toBeInTheDocument();
});

it("shows owned and total count", () => {
  seedCatalog(["C1", "C2", "C3"], ["C1", "C2"]);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getByText(/2.*3|3.*2/)).toBeInTheDocument();
});

it("shows empty catalog message when no paints loaded", () => {
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getByText(/paints\.loading/i)).toBeInTheDocument();
});

it("catalogue error shows a notice with retry instead of spinning", () => {
  const fetch = vi.fn();
  useCatalogStore.setState({ paints: [], status: "error", error: "500 x", fetch } as any);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getByText("errors.catalog")).toBeTruthy();
  fireEvent.click(screen.getByText("errors.retry"));
  expect(fetch).toHaveBeenCalled();
});

it("builds a long catalogue 100 rows at a time", () => {
  seedCatalog(Array.from({ length: 150 }, (_, i) => `C${i}`));
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getAllByRole("checkbox")).toHaveLength(100);
  fireEvent.click(screen.getByText(/paints.show_more/));
  expect(screen.getAllByRole("checkbox")).toHaveLength(150);
});

it("'Mine' lists only owned paints, and search works in it", () => {
  seedCatalog(["C1", "C2", "C3"], ["C1", "C2"]);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  fireEvent.click(screen.getByRole("radio", { name: /paints.mine \(2\)/ }));
  expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "C2" } });
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
});

it("a paint unticked in 'Mine' stays there to be ticked again", () => {
  seedCatalog(["C1", "C2"], ["C1"]);
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  fireEvent.click(screen.getByRole("radio", { name: /paints.mine/ }));
  act(() => useCatalogStore.setState({ ownedCodes: new Set() }));
  expect(screen.getByRole("checkbox")).not.toBeChecked();
});

it("an empty 'Mine' says what to do, and a code equal to the name is not repeated", () => {
  useCatalogStore.setState({ paints: [fakePaint("White Scar", "White Scar")], status: "ready", ownedCodes: new Set() });
  render(<MantineProvider><PaintInventory /></MantineProvider>);
  expect(screen.getAllByText("White Scar")).toHaveLength(1);
  fireEvent.click(screen.getByRole("radio", { name: /paints.mine/ }));
  expect(screen.getByText("paints.none_owned")).toBeInTheDocument();
});
