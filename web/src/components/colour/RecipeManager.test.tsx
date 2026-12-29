import { it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import { RecipeManager } from "./RecipeManager";
import { addRecipes, readRecipes } from "../../lib/browserStore";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it("offers recipe import/export only — no collection buttons", () => {
  const { container } = render(<MantineProvider><RecipeManager /></MantineProvider>);
  expect(screen.getByText("recipes.export")).toBeTruthy();
  expect(screen.getByText("recipes.import")).toBeTruthy();
  expect(screen.queryByText("recipes.collection_export")).toBeNull();
  expect(screen.queryByText("recipes.collection_import")).toBeNull();
  expect(container.querySelector('input[data-kind="collection"]')).toBeNull();
});

it("shows an error notice when an import fails", async () => {
  const { container } = render(<MantineProvider><RecipeManager /></MantineProvider>);
  const input = container.querySelector('input[data-kind="recipes"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(["{}"], "r.json")] } });
  expect(await screen.findByText("errors.import")).toBeTruthy();
});

it("an import keeps your recipes and replaces one with the same name", async () => {
  const recipe = (name: string, hex: string) => ({ name, steps: [{ label: "l", hex }] });
  addRecipes([recipe("skin", "#111111"), recipe("bone", "#222222")]);
  const { container } = render(<MantineProvider><RecipeManager /></MantineProvider>);
  const file = new File([JSON.stringify({ recipes: [recipe("skin", "#999999")] })], "r.json");
  fireEvent.change(container.querySelector('input[data-kind="recipes"]')!, { target: { files: [file] } });
  expect(await screen.findByText("recipes.import_success")).toBeTruthy();
  expect(readRecipes().map((r) => [r.name, r.steps[0].hex])).toEqual([["skin", "#999999"], ["bone", "#222222"]]);
});
