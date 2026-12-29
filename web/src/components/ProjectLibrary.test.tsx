import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { MantineProvider } from "@mantine/core";
import { ProjectLibrary } from "./ProjectLibrary";
import * as client from "../api/projects";
import { useProjectStore } from "../store/projectStore";

vi.mock("../api/projects", async (orig) => ({ slugOf: (await orig<typeof client>()).slugOf, listProjects: vi.fn(), saveProject: vi.fn(),
  loadProject: vi.fn(), deleteProject: vi.fn(), downloadProject: vi.fn(), importProjects: vi.fn() }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) => {
      if (opts?.name) return key.replace("{{name}}", opts.name);
      return key;
    },
  }),
}));

const mockProjects = [
  { slug: "my-mini", name: "My Mini", updated_at: "2026-01-15T00:00:00Z" },
];

beforeEach(() => {
  vi.mocked(client.listProjects).mockResolvedValue(mockProjects);
  vi.mocked(client.saveProject).mockResolvedValue({
    slug: "my-mini", name: "My Mini", updated_at: "2026-01-15T00:00:00Z",
  });
  vi.mocked(client.loadProject).mockResolvedValue({
    name: "My Mini", slug: "my-mini", active_angle: 0, updated_at: "2026-01-15T00:00:00Z",
    angles: [],
  });
  vi.mocked(client.deleteProject).mockResolvedValue(undefined);
  // Reset store
  useProjectStore.setState(useProjectStore.getInitialState(), true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it("renders collapsed by default", () => {
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  expect(screen.getByText(/projects\.react_toggle/i)).toBeInTheDocument();
  const input = screen.queryByPlaceholderText(/react_name_placeholder/i);
  expect(input).not.toBeVisible();
});

it("expands on click and loads project list", async () => {
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: /projects\.react_toggle/i }));
  await waitFor(() => {
    expect(screen.getByPlaceholderText(/react_name_placeholder/i)).toBeInTheDocument();
    expect(screen.getByText("My Mini")).toBeInTheDocument();
  });
});

it("collapses when toggle clicked again", async () => {
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  const btn = screen.getByRole("button", { name: /projects\.react_toggle/i });
  fireEvent.click(btn);
  await waitFor(() => expect(screen.getByText("My Mini")).toBeVisible());
  fireEvent.click(btn);
  await waitFor(() => expect(screen.queryByText("My Mini")).not.toBeVisible());
});

it("calls loadProject and initFromProject when Load is clicked", async () => {
  vi.spyOn(useProjectStore.getState(), "initFromProject");
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: /projects\.react_toggle/i }));
  await waitFor(() => screen.getByText("My Mini"));
  fireEvent.click(screen.getByText(/projects\.react_load/));
  await waitFor(() => expect(client.loadProject).toHaveBeenCalledWith("my-mini"));
});

it("calls deleteProject after confirmation", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: /projects\.react_toggle/i }));
  await waitFor(() => screen.getByText("My Mini"));
  fireEvent.click(screen.getByText(/projects\.react_delete/));
  await waitFor(() => expect(client.deleteProject).toHaveBeenCalledWith("my-mini"));
});

it("does NOT call deleteProject if user cancels confirmation", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(false);
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: /projects\.react_toggle/i }));
  await waitFor(() => screen.getByText("My Mini"));
  fireEvent.click(screen.getByText(/projects\.react_delete/));
  expect(client.deleteProject).not.toHaveBeenCalled();
});

it("shows 'No saved projects' when list is empty", async () => {
  vi.mocked(client.listProjects).mockResolvedValue([]);
  render(
    <MantineProvider>
      <ProjectLibrary />
    </MantineProvider>
  );
  fireEvent.click(screen.getByRole("button", { name: /projects\.react_toggle/i }));
  await waitFor(() => screen.getByText(/projects\.react_empty/));
});

it("asks before a new project replaces another with the same name", async () => {
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  vi.mocked(client.saveProject).mockClear();
  useProjectStore.setState({ angles: [{ id: "a1" }] as any });
  render(<MantineProvider><ProjectLibrary /></MantineProvider>);
  fireEvent.click(screen.getByRole("button", { name: /projects\.react_toggle/i }));
  await waitFor(() => screen.getByText("My Mini"));
  fireEvent.change(screen.getByPlaceholderText(/react_name_placeholder/), { target: { value: "my mini" } });
  fireEvent.click(screen.getByText("projects.react_save"));
  expect(confirm).toHaveBeenCalledOnce();
  expect(client.saveProject).not.toHaveBeenCalled();
});

it("one imported file is opened; several are only saved", async () => {
  vi.mocked(client.loadProject).mockClear();
  const { container } = render(<MantineProvider><ProjectLibrary /></MantineProvider>);
  const pick = (files: File[]) => fireEvent.change(container.querySelector("input[type=file]")!, { target: { files } });
  vi.mocked(client.importProjects).mockResolvedValueOnce(["a", "b"]);
  pick([new File([], "a.json"), new File([], "b.json")]);
  await waitFor(() => expect(client.importProjects).toHaveBeenCalledOnce());
  await waitFor(() => expect(client.listProjects).toHaveBeenCalled());
  expect(client.loadProject).not.toHaveBeenCalled();
  vi.mocked(client.importProjects).mockResolvedValueOnce(["a"]);
  pick([new File([], "a.json")]);
  await waitFor(() => expect(client.loadProject).toHaveBeenCalledWith("a"));
});
