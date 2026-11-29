import { screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Element, Template, World } from "./api";
import { calls, renderAt, routes, signedIn } from "./test-harness";

const middleEarth: World = { id: 7, name: "Middle-earth", description: "Where hobbits live." };
const template = (id: number, name: string, extra: Partial<Template> = {}): Template => ({ id, name, description: "", fields: [], facts: [], ...extra });
const templates: Template[] = [
  template(10, "Character", { description: "A being who can act." }),
  template(11, "Item"),
  template(12, "Location"),
  template(13, "Wizard", { fields: [{ name: "Power", type: "text", list: false }], facts: ["Ages slowly"] }),
];
const element = (id: number, name: string, extra: Partial<Element> = {}): Element => ({ id, name, templates: [], fields: [], facts: [], ...extra });
const elements: Element[] = [
  element(1, "Gandalf", {
    templates: [10, 13],
    fields: [
      { name: "Power", type: "text", list: false, from: 13, values: ["immense"] },
      { name: "Power", type: "text", list: false, from: null, values: [] },
      { name: "Friends", type: { template: 10 }, list: true, from: null, values: [3] },
    ],
    facts: [{ text: "Ages slowly", from: 13 }],
  }),
  element(4, "Orthanc"),
  element(2, "Rivendell", { templates: [12] }),
  element(3, "Sam", { templates: [10] }),
];

beforeEach(() => {
  signedIn();
  routes["GET /api/worlds"] = () => ({ status: 200, body: { worlds: [middleEarth] } });
  routes["GET /api/worlds/7"] = () => ({ status: 200, body: { world: middleEarth, templates, elements } });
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

it("shows a world's elements under each template they use", async () => {
  renderAt("/worlds/7");

  const linksIn = (name: string) => within(screen.getByRole("region", { name })).getAllByRole("link").map((l) => l.textContent);
  await screen.findByRole("region", { name: "Character" });
  expect(linksIn("Character")).toEqual(["Gandalf", "Sam"]);
  expect(linksIn("Location")).toEqual(["Rivendell"]);
  expect(linksIn("Wizard")).toEqual(["Gandalf"]);
  expect(linksIn("No template")).toEqual(["Orthanc"]);
  expect(screen.queryByRole("region", { name: "Item" })).not.toBeInTheDocument();
});

it("lists a world's templates", async () => {
  renderAt("/worlds/7");
  const list = await screen.findByRole("list", { name: "Templates" });
  expect(within(list).getAllByRole("link").map((l) => l.textContent)).toEqual(["Character", "Item", "Location", "Wizard"]);
  expect(within(list).getByRole("link", { name: "Wizard" })).toHaveAttribute("href", "/worlds/7/templates/13/edit");
  expect(within(list).getByText("A being who can act.")).toBeInTheDocument();
});

it("offers the world as a JSON download", async () => {
  renderAt("/worlds/7");
  const link = await screen.findByRole("link", { name: "Download JSON" });
  expect(link).toHaveAttribute("href", "/api/worlds/7/export");
  expect(link).toHaveAttribute("download");
});

it("says when a world has no elements", async () => {
  routes["GET /api/worlds/7"] = () => ({ status: 200, body: { world: middleEarth, templates, elements: [] } });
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
  expect(confirm).toHaveBeenLastCalledWith("Delete Middle-earth and its 4 elements? This can't be undone.");
  expect(sent("DELETE", "/api/worlds/7")).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Delete world" }));
  expect(await screen.findByRole("heading", { name: "Your worlds" })).toBeInTheDocument();
  expect(sent("DELETE", "/api/worlds/7")).toHaveLength(1);
});

it("adds an element using templates, then opens it", async () => {
  const radagast = element(5, "Radagast", { templates: [13] });
  routes["POST /api/worlds/7/elements"] = () => {
    routes["GET /api/worlds/7"] = () => ({ status: 200, body: { world: middleEarth, templates, elements: [...elements, radagast] } });
    return { status: 201, body: { element: radagast } };
  };
  const user = renderAt("/worlds/7");

  await user.click(await screen.findByRole("link", { name: "Add element" }));
  await user.type(await screen.findByLabelText("Name"), "Radagast");
  await user.click(screen.getByRole("checkbox", { name: "Wizard" }));
  await user.click(screen.getByRole("button", { name: "Add element" }));

  expect(await screen.findByRole("heading", { name: "Edit element" })).toBeInTheDocument();
  expect(sent("POST", "/api/worlds/7/elements")).toEqual([{ name: "Radagast", templates: [13] }]);
});

it("shows an element's fields, naming clashes after their template", async () => {
  const user = renderAt("/worlds/7");
  await user.click(within(await screen.findByRole("region", { name: "Wizard" })).getByRole("link", { name: "Gandalf" }));

  expect(await screen.findByLabelText("Wizard-Power")).toHaveValue("immense");
  expect(screen.getByRole("textbox", { name: "Power" })).toHaveValue("");
  expect(screen.getByLabelText("Friends 1")).toHaveDisplayValue("Sam");
  expect(screen.getByLabelText("Fact 1")).toHaveValue("Ages slowly");
});

it("edits an element's name, field values and facts", async () => {
  routes["PUT /api/worlds/7/elements/1"] = (body) => ({ status: 200, body: { element: { ...elements[0], ...body } } });
  const user = renderAt("/worlds/7/elements/1/edit");

  await user.type(await screen.findByLabelText("Name"), " the White");
  await user.clear(screen.getByLabelText("Wizard-Power"));
  await user.type(screen.getByLabelText("Wizard-Power"), "greater");
  await user.click(screen.getByRole("button", { name: "Add Friends" }));
  await user.selectOptions(screen.getByLabelText("Friends 2"), "Gandalf");
  await user.click(screen.getByRole("button", { name: "Add fact" }));
  await user.type(screen.getByLabelText("Fact 2"), "Came back");
  await user.click(screen.getByRole("button", { name: "Move Fact 2 up" }));
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("PUT", "/api/worlds/7/elements/1")).toEqual([
    {
      name: "Gandalf the White",
      fields: [
        { name: "Power", type: "text", list: false, from: 13, values: ["greater"] },
        { name: "Power", type: "text", list: false, from: null, values: [] },
        { name: "Friends", type: { template: 10 }, list: true, from: null, values: [3, 1] },
      ],
      facts: [
        { text: "Came back", from: null },
        { text: "Ages slowly", from: 13 },
      ],
    },
  ]);
});

it("adds a typed field of the element's own", async () => {
  routes["PUT /api/worlds/7/elements/4"] = (body) => ({ status: 200, body: { element: { ...elements[1], ...body } } });
  const user = renderAt("/worlds/7/elements/4/edit");

  await user.click(await screen.findByRole("button", { name: "Add field" }));
  const field = screen.getByRole("group", { name: "New field" });
  await user.type(within(field).getByLabelText("Field name"), "Height");
  await user.selectOptions(within(field).getByLabelText("Type"), "Integer");
  await user.type(screen.getByLabelText("Height"), "500");
  await user.click(screen.getByRole("button", { name: "Save" }));

  await screen.findByRole("heading", { name: "Middle-earth" });
  expect(sent("PUT", "/api/worlds/7/elements/4")).toEqual([
    { name: "Orthanc", fields: [{ name: "Height", type: "integer", list: false, from: null, values: [500] }], facts: [] },
  ]);
});

it("saves, then starts using a template", async () => {
  routes["PUT /api/worlds/7/elements/4"] = (body) => ({ status: 200, body: { element: { ...elements[1], ...body } } });
  routes["POST /api/worlds/7/elements/4/templates"] = () => ({
    status: 200,
    body: { element: element(4, "Orthanc tower", { templates: [12], fields: [{ name: "Region", type: "text", list: false, from: 12, values: [] }] }) },
  });
  const user = renderAt("/worlds/7/elements/4/edit");

  await user.type(await screen.findByLabelText("Name"), " tower");
  await user.selectOptions(screen.getByLabelText("Template to use"), "Location");
  await user.click(screen.getByRole("button", { name: "Use template" }));

  expect(await screen.findByLabelText("Region")).toBeInTheDocument();
  expect(screen.getByText("From Location")).toBeInTheDocument();
  expect(calls.map((c) => `${c.method} ${c.path}`).slice(-2)).toEqual(["PUT /api/worlds/7/elements/4", "POST /api/worlds/7/elements/4/templates"]);
  expect(sent("POST", "/api/worlds/7/elements/4/templates")).toEqual([{ template: 12 }]);
});

it("asks whether to keep a template's fields when it stops using it", async () => {
  routes["PUT /api/worlds/7/elements/1"] = () => ({ status: 200, body: { element: elements[0] } });
  routes["DELETE /api/worlds/7/elements/1/templates/13?keep=false"] = () => ({
    status: 200,
    body: { element: { ...elements[0], templates: [10], fields: [], facts: [] } },
  });
  const user = renderAt("/worlds/7/elements/1/edit");

  await user.click(await screen.findByRole("button", { name: "Stop using Wizard" }));
  expect(screen.getByText("Keep Wizard's fields and facts as Gandalf's own?")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Discard" }));

  expect(await screen.findByRole("button", { name: "Stop using Character" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Stop using Wizard" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Wizard-Power")).not.toBeInTheDocument();
});

it("adds a template with fields and facts", async () => {
  routes["POST /api/worlds/7/templates"] = () => ({ status: 201, body: { template: template(14, "Hobbit") } });
  const user = renderAt("/worlds/7");

  await user.click(await screen.findByRole("link", { name: "Add template" }));
  await user.type(await screen.findByLabelText("Name"), "Hobbit");
  await user.click(screen.getByRole("button", { name: "Add field" }));
  await user.type(screen.getByLabelText("Field name"), "Friend");
  await user.selectOptions(screen.getByLabelText("Type"), "Character");
  await user.click(screen.getByLabelText("List"));
  await user.click(screen.getByRole("button", { name: "Add fact" }));
  await user.type(screen.getByLabelText("Fact 1"), "Loves food");
  await user.click(screen.getByRole("button", { name: "Add template" }));

  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("POST", "/api/worlds/7/templates")).toEqual([
    { name: "Hobbit", description: "", fields: [{ name: "Friend", type: { template: 10 }, list: true }], facts: ["Loves food"] },
  ]);
});

it("deletes a template after saying what happens to the elements using it", async () => {
  routes["DELETE /api/worlds/7/templates/10"] = () => ({ status: 204 });
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  const user = renderAt("/worlds/7/templates/10/edit");

  await user.click(await screen.findByRole("button", { name: "Delete template" }));
  expect(confirm).toHaveBeenCalledWith("Delete Character? 2 elements use it and will keep its fields and facts as their own. This can't be undone.");
  expect(await screen.findByRole("heading", { name: "Middle-earth" })).toBeInTheDocument();
  expect(sent("DELETE", "/api/worlds/7/templates/10")).toHaveLength(1);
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

it("says when a template doesn't exist", async () => {
  renderAt("/worlds/7/templates/99/edit");
  expect(await screen.findByRole("alert")).toHaveTextContent("Template not found.");
});
