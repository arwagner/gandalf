import { NAME_TAKEN, type Db } from "../db.js";
import {
  cleanDefinitions,
  cleanFacts,
  cleanName,
  cleanValues,
  freeName,
  isInvalid,
  nameKey,
  type Element,
  type ElementFact,
  type ElementField,
  type FieldDefinition,
  type FieldType,
  type Invalid,
  type PrimitiveType,
  type Template,
  type Value,
  type World,
} from "./fields.js";

export type TemplateInput = { name: string; description: string; fields: FieldDefinition[]; facts: string[] };
export type ElementInput = { name: string; fields: ElementField[]; facts: ElementFact[] };
export type WorldContents = { world: World; templates: Template[]; elements: Element[] };

/** Every new World starts with these, to edit or delete. */
const STARTER_TEMPLATES = [
  ["Character", "A being who can act: a person, monster, god, animal."],
  ["Location", "A place."],
  ["Item", "An object."],
  ["Faction", "A group of Characters with a shared identity or purpose."],
  ["Concept", "An idea."],
  ["Event", "Something that happens."],
] as const;

const isNameClash = (err: unknown) =>
  err instanceof Error && (/UNIQUE constraint failed: \w+\.\w+, \w+\.name_key/.test(err.message) || err.message.includes(NAME_TAKEN));

/** Runs `write`, returning "taken" instead of throwing when the name is already used. */
function unlessTaken<T>(write: () => T): T | "taken" {
  try {
    return write();
  } catch (err) {
    if (isNameClash(err)) return "taken";
    throw err;
  }
}

function inTransaction<T>(db: Db, work: () => T): T {
  db.exec("BEGIN");
  try {
    const result = work();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** A Field's type as stored: a Template type is "template" plus the Template's id. */
type TypeColumns = { type: string; type_template_id: number | null };
const typeColumns = (type: FieldType): TypeColumns =>
  typeof type === "object" ? { type: "template", type_template_id: type.template } : { type, type_template_id: null };
const typeOf = (row: TypeColumns): FieldType => (row.type === "template" ? { template: Number(row.type_template_id) } : (row.type as PrimitiveType));

type DefinitionRow = TypeColumns & { owner: number; name: string; list: number };
const definitionOf = (row: DefinitionRow): FieldDefinition => ({ name: row.name, type: typeOf(row), list: row.list === 1 });

function groupBy<R extends { owner: number }>(rows: R[]): Map<number, R[]> {
  const groups = new Map<number, R[]>();
  for (const row of rows) groups.set(row.owner, [...(groups.get(row.owner) ?? []), row]);
  return groups;
}

// Binds a world id, then a user id.
const OWNED_WORLD = "world_id = (SELECT id FROM worlds WHERE id = ? AND user_id = ?)";

/** Every method is scoped to one user: another user's worlds behave as if they don't exist. */
export class WorldStore {
  constructor(
    private readonly db: Db,
    private readonly now: () => number,
  ) {}

  private all<R>(sql: string, ...params: (number | string | null)[]): R[] {
    return this.db.prepare(sql).all(...params) as R[];
  }

  private run(sql: string, ...params: (number | string | null)[]): void {
    this.db.prepare(sql).run(...params);
  }

  // ---- Worlds

  listWorlds(userId: number): World[] {
    return this.all("SELECT id, name, description FROM worlds WHERE user_id = ? ORDER BY name_key, id", userId);
  }

  getWorld(userId: number, worldId: number): World | undefined {
    return this.db.prepare("SELECT id, name, description FROM worlds WHERE id = ? AND user_id = ?").get(worldId, userId) as World | undefined;
  }

  /** The World with all its Templates and Elements, or undefined if the user has no such world. */
  readWorld(userId: number, worldId: number): WorldContents | undefined {
    const world = this.getWorld(userId, worldId);
    if (!world) return undefined;
    return { world, templates: this.templates(worldId), elements: this.elements(worldId) };
  }

  createWorld(userId: number, rawName: string, description: string): World | "taken" | Invalid {
    const name = cleanName(rawName);
    if (isInvalid(name)) return name;
    return unlessTaken(() =>
      inTransaction(this.db, () => {
        const world = this.db
          .prepare("INSERT INTO worlds (user_id, name, name_key, description, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id, name, description")
          .get(userId, name, nameKey(name), description.trim(), this.now()) as World;
        for (const [templateName, templateDescription] of STARTER_TEMPLATES) {
          this.run(
            "INSERT INTO templates (world_id, name, name_key, description, created_at) VALUES (?, ?, ?, ?, ?)",
            world.id,
            templateName,
            nameKey(templateName),
            templateDescription,
            this.now(),
          );
        }
        return world;
      }),
    );
  }

  /** Returns undefined if the user has no such world. */
  updateWorld(userId: number, worldId: number, rawName: string, description: string): World | "taken" | Invalid | undefined {
    const name = cleanName(rawName);
    if (isInvalid(name)) return name;
    return unlessTaken(
      () =>
        this.db
          .prepare("UPDATE worlds SET name = ?, name_key = ?, description = ? WHERE id = ? AND user_id = ? RETURNING id, name, description")
          .get(name, nameKey(name), description.trim(), worldId, userId) as World | undefined,
    );
  }

  /** Deletes the world and everything in it. Returns false if the user has no such world. */
  deleteWorld(userId: number, worldId: number): boolean {
    return this.db.prepare("DELETE FROM worlds WHERE id = ? AND user_id = ?").run(worldId, userId).changes > 0;
  }

  // ---- Templates

  /** Returns undefined if the user has no such world. */
  createTemplate(userId: number, worldId: number, input: TemplateInput): Template | "taken" | Invalid | undefined {
    if (!this.getWorld(userId, worldId)) return undefined;
    const clean = this.cleanTemplate(worldId, input);
    if (isInvalid(clean)) return clean;
    return unlessTaken(() =>
      inTransaction(this.db, () => {
        const { id } = this.db
          .prepare("INSERT INTO templates (world_id, name, name_key, description, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id")
          .get(worldId, clean.name, nameKey(clean.name), clean.description, this.now()) as { id: number };
        this.writeTemplateParts(id, clean);
        return this.template(worldId, id);
      }),
    );
  }

  /** Changes only the Template: Elements that already use it keep their copies (docs/adr/0001). */
  updateTemplate(userId: number, worldId: number, templateId: number, input: TemplateInput): Template | "taken" | Invalid | undefined {
    if (!this.templateIn(userId, worldId, templateId)) return undefined;
    const clean = this.cleanTemplate(worldId, input);
    if (isInvalid(clean)) return clean;
    return unlessTaken(() =>
      inTransaction(this.db, () => {
        this.run("UPDATE templates SET name = ?, name_key = ?, description = ? WHERE id = ?", clean.name, nameKey(clean.name), clean.description, templateId);
        this.writeTemplateParts(templateId, clean);
        return this.template(worldId, templateId);
      }),
    );
  }

  /**
   * Elements that used the Template keep its Fields and Facts as their own, and Fields whose type was the Template
   * become text holding the names of the Elements they pointed at. Returns false if there's no such Template.
   */
  deleteTemplate(userId: number, worldId: number, templateId: number): boolean {
    const template = this.templateIn(userId, worldId, templateId);
    if (!template) return false;
    inTransaction(this.db, () => {
      for (const { element_id } of this.all<{ element_id: number }>("SELECT element_id FROM element_templates WHERE template_id = ?", templateId)) {
        this.detachCopies(element_id, template);
      }
      this.retypeAsText(worldId, templateId);
      this.run("DELETE FROM templates WHERE id = ?", templateId);
    });
    return true;
  }

  private cleanTemplate(worldId: number, input: TemplateInput): TemplateInput | Invalid {
    const name = cleanName(input.name);
    if (isInvalid(name)) return name;
    const fields = cleanDefinitions(input.fields, this.templateIds(worldId));
    if (isInvalid(fields)) return fields;
    const facts = cleanFacts(input.facts.map((text) => ({ text })));
    if (isInvalid(facts)) return facts;
    return { name, description: input.description.trim(), fields, facts: facts.map((f) => f.text) };
  }

  private writeTemplateParts(templateId: number, { fields, facts }: TemplateInput): void {
    this.run("DELETE FROM template_fields WHERE template_id = ?", templateId);
    this.run("DELETE FROM template_facts WHERE template_id = ?", templateId);
    fields.forEach((f, i) => {
      const { type, type_template_id } = typeColumns(f.type);
      this.run(
        "INSERT INTO template_fields (template_id, position, name, type, type_template_id, list) VALUES (?, ?, ?, ?, ?, ?)",
        templateId,
        i,
        f.name,
        type,
        type_template_id,
        f.list ? 1 : 0,
      );
    });
    facts.forEach((text, i) => this.run("INSERT INTO template_facts (template_id, position, text) VALUES (?, ?, ?)", templateId, i, text));
  }

  private templateIn(userId: number, worldId: number, templateId: number): { id: number; name: string } | undefined {
    return this.db.prepare(`SELECT id, name FROM templates WHERE id = ? AND ${OWNED_WORLD}`).get(templateId, worldId, userId) as
      | { id: number; name: string }
      | undefined;
  }

  private templateIds(worldId: number): Set<number> {
    return new Set(this.all<{ id: number }>("SELECT id FROM templates WHERE world_id = ?", worldId).map((r) => r.id));
  }

  private templates(worldId: number): Template[] {
    const fields = groupBy(
      this.all<DefinitionRow>(
        `SELECT f.template_id AS owner, f.name, f.type, f.type_template_id, f.list
         FROM template_fields f JOIN templates t ON t.id = f.template_id WHERE t.world_id = ? ORDER BY f.position`,
        worldId,
      ),
    );
    const facts = groupBy(
      this.all<{ owner: number; text: string }>(
        `SELECT f.template_id AS owner, f.text FROM template_facts f JOIN templates t ON t.id = f.template_id WHERE t.world_id = ? ORDER BY f.position`,
        worldId,
      ),
    );
    return this.all<{ id: number; name: string; description: string }>(
      "SELECT id, name, description FROM templates WHERE world_id = ? ORDER BY name_key, id",
      worldId,
    ).map((t) => ({ ...t, fields: (fields.get(t.id) ?? []).map(definitionOf), facts: (facts.get(t.id) ?? []).map((f) => f.text) }));
  }

  private template(worldId: number, templateId: number): Template {
    const template = this.templates(worldId).find((t) => t.id === templateId);
    if (!template) throw new Error(`no template ${templateId} in world ${worldId}`);
    return template;
  }

  // ---- Elements

  /** Creates the Element using `templateIds`, copying their Fields and Facts. Returns undefined if the user has no such world. */
  createElement(userId: number, worldId: number, rawName: string, templateIds: number[]): Element | "taken" | Invalid | undefined {
    if (!this.getWorld(userId, worldId)) return undefined;
    const name = cleanName(rawName);
    if (isInvalid(name)) return name;
    const known = this.templateIds(worldId);
    if (!templateIds.every((t) => known.has(t))) return { invalid: "That template isn't in this world." };
    return unlessTaken(() =>
      inTransaction(this.db, () => {
        const { id } = this.db
          .prepare("INSERT INTO elements (world_id, name, name_key, created_at) VALUES (?, ?, ?, ?) RETURNING id")
          .get(worldId, name, nameKey(name), this.now()) as { id: number };
        for (const templateId of new Set(templateIds)) this.copyTemplate(id, templateId);
        return this.element(worldId, id);
      }),
    );
  }

  /** Replaces the Element's name, Fields and Facts. Returns undefined if the user has no such world, or it has no such element. */
  updateElement(userId: number, worldId: number, elementId: number, input: ElementInput): Element | "taken" | Invalid | undefined {
    if (!this.elementIn(userId, worldId, elementId)) return undefined;
    const name = cleanName(input.name);
    if (isInvalid(name)) return name;

    const users = this.templateUsers(worldId);
    const usesTemplate = (element: number, template: number) => users.get(template)?.has(element) ?? false;
    if (![...input.fields, ...input.facts].every((x) => x.from === null || usesTemplate(elementId, x.from))) {
      return { invalid: "Fields and facts can only come from templates this element uses." };
    }
    const definitions = cleanDefinitions(input.fields, this.templateIds(worldId), (f) => f.from);
    if (isInvalid(definitions)) return definitions;
    const fields: ElementField[] = [];
    for (const field of definitions) {
      const values = cleanValues(field, field.values, usesTemplate);
      if (isInvalid(values)) return values;
      fields.push({ ...field, values });
    }
    const facts = cleanFacts(input.facts);
    if (isInvalid(facts)) return facts;

    return unlessTaken(() =>
      inTransaction(this.db, () => {
        this.run("UPDATE elements SET name = ?, name_key = ? WHERE id = ?", name, nameKey(name), elementId);
        this.writeElementParts(elementId, fields, facts);
        return this.element(worldId, elementId);
      }),
    );
  }

  /** Clears any Field values pointing at the Element. Returns false if the user has no such world, or it has no such element. */
  deleteElement(userId: number, worldId: number, elementId: number): boolean {
    if (!this.elementIn(userId, worldId, elementId)) return false;
    inTransaction(this.db, () => {
      this.clearReferences(worldId, elementId);
      this.run("DELETE FROM elements WHERE id = ?", elementId);
    });
    return true;
  }

  /** Starts using the Template, copying its Fields and Facts. Returns undefined if the element or template doesn't exist. */
  useTemplate(userId: number, worldId: number, elementId: number, templateId: number): Element | "already" | undefined {
    if (!this.elementIn(userId, worldId, elementId) || !this.templateIn(userId, worldId, templateId)) return undefined;
    if (this.templateUsers(worldId).get(templateId)?.has(elementId)) return "already";
    inTransaction(this.db, () => this.copyTemplate(elementId, templateId));
    return this.element(worldId, elementId);
  }

  /**
   * Stops using the Template. With `keep`, its copied Fields and Facts become the Element's own; otherwise they go.
   * Either way, Fields of the Template's type stop pointing at the Element.
   */
  stopUsingTemplate(userId: number, worldId: number, elementId: number, templateId: number, keep: boolean): Element | "unused" | undefined {
    const template = this.templateIn(userId, worldId, templateId);
    if (!this.elementIn(userId, worldId, elementId) || !template) return undefined;
    if (!this.templateUsers(worldId).get(templateId)?.has(elementId)) return "unused";
    inTransaction(this.db, () => {
      if (keep) {
        this.detachCopies(elementId, template);
      } else {
        this.run("DELETE FROM element_fields WHERE element_id = ? AND from_template_id = ?", elementId, templateId);
        this.run("DELETE FROM element_facts WHERE element_id = ? AND from_template_id = ?", elementId, templateId);
      }
      this.clearReferences(worldId, elementId, templateId);
      this.run("DELETE FROM element_templates WHERE element_id = ? AND template_id = ?", elementId, templateId);
    });
    return this.element(worldId, elementId);
  }

  private elementIn(userId: number, worldId: number, elementId: number): boolean {
    return this.db.prepare(`SELECT 1 FROM elements WHERE id = ? AND ${OWNED_WORLD}`).get(elementId, worldId, userId) !== undefined;
  }

  /** For each Template in the world, the Elements that use it. */
  private templateUsers(worldId: number): Map<number, Set<number>> {
    const users = new Map<number, Set<number>>();
    for (const { template_id, element_id } of this.all<{ template_id: number; element_id: number }>(
      "SELECT et.template_id, et.element_id FROM element_templates et JOIN elements e ON e.id = et.element_id WHERE e.world_id = ?",
      worldId,
    )) {
      users.set(template_id, (users.get(template_id) ?? new Set()).add(element_id));
    }
    return users;
  }

  private copyTemplate(elementId: number, templateId: number): void {
    this.run("INSERT INTO element_templates (element_id, template_id) VALUES (?, ?)", elementId, templateId);
    // Template positions run 0, 1, 2…, so adding them to the next free position keeps their order.
    this.run(
      `INSERT INTO element_fields (element_id, position, from_template_id, name, type, type_template_id, list, values_json)
       SELECT ?, ? + position, template_id, name, type, type_template_id, list, '[]' FROM template_fields WHERE template_id = ?`,
      elementId,
      this.nextPosition("element_fields", elementId),
      templateId,
    );
    this.run(
      `INSERT INTO element_facts (element_id, position, from_template_id, text)
       SELECT ?, ? + position, template_id, text FROM template_facts WHERE template_id = ?`,
      elementId,
      this.nextPosition("element_facts", elementId),
      templateId,
    );
  }

  private nextPosition(table: "element_fields" | "element_facts", elementId: number): number {
    return (this.db.prepare(`SELECT COALESCE(MAX(position) + 1, 0) AS next FROM ${table} WHERE element_id = ?`).get(elementId) as { next: number }).next;
  }

  /** Makes the Fields and Facts copied from `template` the Element's own, renaming clashes to "Template-Field". */
  private detachCopies(elementId: number, template: { id: number; name: string }): void {
    const taken = new Set(
      this.all<{ name: string }>("SELECT name FROM element_fields WHERE element_id = ? AND from_template_id IS NULL", elementId).map((r) => nameKey(r.name)),
    );
    for (const field of this.all<{ position: number; name: string }>(
      "SELECT position, name FROM element_fields WHERE element_id = ? AND from_template_id = ? ORDER BY position",
      elementId,
      template.id,
    )) {
      const name = taken.has(nameKey(field.name)) ? freeName(`${template.name}-${field.name}`, taken) : field.name;
      taken.add(nameKey(name));
      this.run("UPDATE element_fields SET from_template_id = NULL, name = ? WHERE element_id = ? AND position = ?", name, elementId, field.position);
    }
    this.run("UPDATE element_facts SET from_template_id = NULL WHERE element_id = ? AND from_template_id = ?", elementId, template.id);
  }

  /** Turns Fields whose type is the Template into text, each value becoming the name of the Element it pointed at. */
  private retypeAsText(worldId: number, templateId: number): void {
    const names = new Map(this.all<{ id: number; name: string }>("SELECT id, name FROM elements WHERE world_id = ?", worldId).map((r) => [r.id, r.name]));
    for (const field of this.all<{ element_id: number; position: number; values_json: string }>(
      "SELECT element_id, position, values_json FROM element_fields WHERE type_template_id = ?",
      templateId,
    )) {
      const values = (JSON.parse(field.values_json) as number[]).flatMap((id) => names.get(id) ?? []);
      this.run(
        "UPDATE element_fields SET type = 'text', type_template_id = NULL, values_json = ? WHERE element_id = ? AND position = ?",
        JSON.stringify(values),
        field.element_id,
        field.position,
      );
    }
    this.run("UPDATE template_fields SET type = 'text', type_template_id = NULL WHERE type_template_id = ?", templateId);
  }

  /** Removes the Element from the values of Fields whose type is `templateId`, or any Template if it's left out. */
  private clearReferences(worldId: number, elementId: number, templateId?: number): void {
    const rows = this.all<{ element_id: number; position: number; values_json: string }>(
      `SELECT f.element_id, f.position, f.values_json FROM element_fields f JOIN elements e ON e.id = f.element_id
       WHERE e.world_id = ? AND ${templateId === undefined ? "f.type_template_id IS NOT NULL" : "f.type_template_id = ?"}`,
      ...(templateId === undefined ? [worldId] : [worldId, templateId]),
    );
    for (const field of rows) {
      const values = JSON.parse(field.values_json) as Value[];
      const kept = values.filter((v) => v !== elementId);
      if (kept.length === values.length) continue;
      this.run("UPDATE element_fields SET values_json = ? WHERE element_id = ? AND position = ?", JSON.stringify(kept), field.element_id, field.position);
    }
  }

  private writeElementParts(elementId: number, fields: ElementField[], facts: ElementFact[]): void {
    this.run("DELETE FROM element_fields WHERE element_id = ?", elementId);
    this.run("DELETE FROM element_facts WHERE element_id = ?", elementId);
    fields.forEach((f, i) => {
      const { type, type_template_id } = typeColumns(f.type);
      this.run(
        `INSERT INTO element_fields (element_id, position, from_template_id, name, type, type_template_id, list, values_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        elementId,
        i,
        f.from,
        f.name,
        type,
        type_template_id,
        f.list ? 1 : 0,
        JSON.stringify(f.values),
      );
    });
    facts.forEach((f, i) =>
      this.run("INSERT INTO element_facts (element_id, position, from_template_id, text) VALUES (?, ?, ?, ?)", elementId, i, f.from, f.text),
    );
  }

  private elements(worldId: number): Element[] {
    const uses = groupBy(
      this.all<{ owner: number; template_id: number }>(
        `SELECT et.element_id AS owner, et.template_id FROM element_templates et JOIN templates t ON t.id = et.template_id
         WHERE t.world_id = ? ORDER BY t.name_key, t.id`,
        worldId,
      ),
    );
    const fields = groupBy(
      this.all<DefinitionRow & { from_template_id: number | null; values_json: string }>(
        `SELECT f.element_id AS owner, f.from_template_id, f.name, f.type, f.type_template_id, f.list, f.values_json
         FROM element_fields f JOIN elements e ON e.id = f.element_id WHERE e.world_id = ? ORDER BY f.position`,
        worldId,
      ),
    );
    const facts = groupBy(
      this.all<{ owner: number; from_template_id: number | null; text: string }>(
        `SELECT f.element_id AS owner, f.from_template_id, f.text FROM element_facts f JOIN elements e ON e.id = f.element_id
         WHERE e.world_id = ? ORDER BY f.position`,
        worldId,
      ),
    );
    return this.all<{ id: number; name: string }>("SELECT id, name FROM elements WHERE world_id = ? ORDER BY name_key, id", worldId).map((e) => ({
      ...e,
      templates: (uses.get(e.id) ?? []).map((u) => u.template_id),
      fields: (fields.get(e.id) ?? []).map((f) => ({
        ...definitionOf(f),
        from: f.from_template_id,
        values: JSON.parse(f.values_json) as Value[],
      })),
      facts: (facts.get(e.id) ?? []).map((f) => ({ text: f.text, from: f.from_template_id })),
    }));
  }

  private element(worldId: number, elementId: number): Element {
    const element = this.elements(worldId).find((e) => e.id === elementId);
    if (!element) throw new Error(`no element ${elementId} in world ${worldId}`);
    return element;
  }
}
