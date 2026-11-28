import { screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Element, World } from "./api";
import { calls, renderAt, routes, signedIn } from "./test-harness";

const middleEarth: World = { id: 7, name: "Middle-earth", description: "Where hobbits live." };
const elements: Element[] = [
  { id: 1, name: "Gandalf", kind: "Character" },
  { id: 2, name: "Rivendell", kind: "Location" },
  { id: 3, name: "Sam", kind: "Character" },
];

beforeEach(() => {
  signedIn();
  routes["GET /api/worlds"] = () => ({ status: 200, body: { worlds: [middleEarth] } });
  routes["GET /api/worlds/7"] = () => ({ status: 200, body: { world: middleEarth, elements } });
});

const sent = (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path).map((c) => c.body);

it("lists your worlds", async () => {
  renderAt("/");
  expect(await screen.findByRole("link", { name: "Middle-earth" })).toHaveAttribute("href", "/worlds/7");
  expect(screen.getByText("Where hobbits live.")).toBeInTheDocument();
});

it("says when you have no worlds", async () => {
  routes["GET /api/worlds"] = () => ({ status: 200, body: { worlds: [] } });
  renderAt("/");
  expect(await screen.findByText(/No worlds yet/)).toBeInTheDocument();
});

it("creates a world and opens it", async () => {
  routes["POST /api/worlds"] = () => ({ status: 201, body: { world: middleEarth } });
  const user = renderAt("/");

  await user.click(await screen.findByRole("link", { name: "New world" }));
  await user.type(screen.getByLabelText("Name"), "Middle-earth");
  await user.type(screen.getByLabelText("Description (optional)"), "Where hobbits live.");
  await user.click(screen.getByRole("button", { name: "Create world" }));

  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("POST", "/api/worlds")).toEqual([{ name: "Middle-earth", description: "Where hobbits live." }]);
});

it("shows the server's error when a name is taken", async () => {
  routes["POST /api/worlds"] = () => ({ status: 409, body: { error: "You already have a world with that name." } });
  const user = renderAt("/worlds/new");

  await user.type(await screen.findByLabelText("Name"), "Middle-earth");
  await user.click(screen.getByRole("button", { name: "Create world" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("You already have a world with that name.");
});

it("shows a world's elements grouped by kind", async () => {
  renderAt("/worlds/7");

  const characters = await screen.findByRole("region", { name: "Character" });
  expect(within(characters).getAllByRole("link").map((l) => l.textContent)).toEqual(["Gandalf", "Sam"]);
  const locations = screen.getByRole("region", { name: "Location" });
  expect(within(locations).getAllByRole("link").map((l) => l.textContent)).toEqual(["Rivendell"]);
  expect(screen.queryByRole("region", { name: "Item" })).not.toBeInTheDocument();
});

it("says when a world has no elements", async () => {
  routes["GET /api/worlds/7"] = () => ({ status: 200, body: { world: middleEarth, elements: [] } });
  renderAt("/worlds/7");
  expect(await screen.findByText(/No elements yet/)).toBeInTheDocument();
});

it("says when a world doesn't exist", async () => {
  renderAt("/worlds/99");
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Back to your worlds" })).toBeInTheDocument();
});

it("edits a world", async () => {
  routes["PUT /api/worlds/7"] = (body) => ({ status: 200, body: { world: { ...middleEarth, ...body } } });
  const user = renderAt("/worlds/7");

  await user.click(await screen.findByRole("link", { name: "Edit world" }));
  const name = await screen.findByLabelText("Name");
  expect(name).toHaveValue("Middle-earth");
  await user.clear(name);
  await user.type(name, "Endor");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Elements" })).toBeInTheDocument();
  expect(sent("PUT", "/api/worlds/7")).toEqual([{ name: "Endor", description: "Where hobbits live." }]);
});

it("deletes a world after confirming", async () => {
  routes["DELETE /api/worlds/7"] = () => ({ status: 204 });
  const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
  const user = renderAt("/worlds/7/edit");

  await user.click(await screen.findByRole("button", { name: "Delete world" }));
  expect(confirm).toHaveBeenLastCalledWith("Delete Middle-earth and its 3 elements? This can't be undone.");
  expect(sent("DELETE", "/api/worlds/7")).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Delete world" }));
  expect(await screen.findByRole("heading", { name: "Your worlds" })).toBeInTheDocument();
  expect(sent("DELETE", "/api/worlds/7")).toHaveLength(1);
});

it("adds an element", async () => {
  routes["POST /api/worlds/7/elements"] = () => ({ status: 201, body: { element: { id: 4, name: "The One Ring", kind: "Item" } } });
  const user = renderAt("/worlds/7");

  await user.click(await screen.findByRole("link", { name: "Add element" }));
  expect(await screen.findByLabelText("Kind")).toHaveValue("Character");
  await user.type(screen.getByLabelText("Name"), "The One Ring");
  await user.selectOptions(screen.getByLabelText("Kind"), "Item");
  await user.click(screen.getByRole("button", { name: "Add element" }));

  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("POST", "/api/worlds/7/elements")).toEqual([{ name: "The One Ring", kind: "Item" }]);
});

it("edits an element, including its kind", async () => {
  routes["PUT /api/worlds/7/elements/1"] = (body) => ({ status: 200, body: { element: { id: 1, ...body } } });
  const user = renderAt("/worlds/7");

  await user.click(within(await screen.findByRole("region", { name: "Character" })).getByRole("link", { name: "Gandalf" }));
  expect(await screen.findByLabelText("Name")).toHaveValue("Gandalf");
  expect(screen.getByLabelText("Kind")).toHaveValue("Character");
  await user.type(screen.getByLabelText("Name"), " the White");
  await user.selectOptions(screen.getByLabelText("Kind"), "Concept");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("PUT", "/api/worlds/7/elements/1")).toEqual([{ name: "Gandalf the White", kind: "Concept" }]);
});

it("deletes an element after confirming", async () => {
  routes["DELETE /api/worlds/7/elements/2"] = () => ({ status: 204 });
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const user = renderAt("/worlds/7/elements/2/edit");

  await user.click(await screen.findByRole("button", { name: "Delete element" }));
  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("DELETE", "/api/worlds/7/elements/2")).toHaveLength(1);
});

it("says when an element doesn't exist", async () => {
  renderAt("/worlds/7/elements/99/edit");
  expect(await screen.findByRole("alert")).toHaveTextContent("Element not found.");
});
