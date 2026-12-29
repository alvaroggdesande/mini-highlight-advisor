import { afterEach, expect, it, vi } from "vitest";
import { track } from "./track";

const w = window as { goatcounter?: unknown };
afterEach(() => { delete w.goatcounter; vi.restoreAllMocks(); });

it("does nothing when the counter is blocked", () => {
  expect(() => track("blocked")).not.toThrow();
});

it("counts each step once per visit", () => {
  const count = vi.fn();
  w.goatcounter = { count };
  track("uploaded"); track("uploaded"); track("steps");
  expect(count.mock.calls.map(([hit]) => hit.path)).toEqual(["app: uploaded", "app: steps"]);
  expect(count.mock.calls[0][0].event).toBe(true);
});

it("a failing counter never reaches the painter", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  w.goatcounter = { count: () => { throw new Error("no"); } };
  expect(() => track("failing")).not.toThrow();
});
