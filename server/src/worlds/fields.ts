/** Field types other than a Template. A Field whose type is a Template holds Elements that use it. */
export const PRIMITIVE_TYPES = ["text", "longText", "integer", "number", "boolean"] as const;
export type PrimitiveType = (typeof PRIMITIVE_TYPES)[number];
export type FieldType = PrimitiveType | { template: number };

export type Value = string | number | boolean;

export type FieldDefinition = { name: string; type: FieldType; list: boolean };
/** `from` is the Template the Field was copied from, or null for the Element's own. */
export type ElementField = FieldDefinition & { from: number | null; values: Value[] };
export type ElementFact = { text: string; from: number | null };

export type World = { id: number; name: string; description: string };
export type Template = { id: number; name: string; description: string; fields: FieldDefinition[]; facts: string[] };
export type Element = { id: number; name: string; templates: number[]; fields: ElementField[]; facts: ElementFact[] };

export const MAX_NAME = 100;
export const MAX_DESCRIPTION = 2000;
export const MAX_TEXT = 2000;
export const MAX_LONG_TEXT = 20000;
export const MAX_FIELDS = 100;
export const MAX_FACTS = 200;
export const MAX_VALUES = 100;

/** A reason the input can't be saved, worded for the person who typed it. */
export type Invalid = { invalid: string };
export const isInvalid = (x: unknown): x is Invalid => typeof x === "object" && x !== null && "invalid" in x;

/** Names clash when they match ignoring case, including non-ASCII letters (SQLite's NOCASE only folds ASCII). */
export const nameKey = (name: string) => name.normalize("NFC").toLowerCase();

/** The trimmed name, or why it won't do. */
export function cleanName(raw: string): string | Invalid {
  const name = raw.trim();
  if (!name) return { invalid: "Give it a name." };
  if (name.length > MAX_NAME) return { invalid: `Names can be at most ${MAX_NAME} characters.` };
  return name;
}

/** `base`, or `base-2`, `base-3`… whichever is first not in `taken` (a set of name keys). */
export function freeName(base: string, taken: Set<string>): string {
  if (!taken.has(nameKey(base))) return base;
  for (let n = 2; ; n++) if (!taken.has(nameKey(`${base}-${n}`))) return `${base}-${n}`;
}

/** Trims each Fact's text, dropping empty ones. */
export function cleanFacts<F extends { text: string }>(facts: F[]): F[] | Invalid {
  const cleaned = facts.map((f) => ({ ...f, text: f.text.trim() })).filter((f) => f.text);
  if (cleaned.some((f) => f.text.length > MAX_TEXT)) return { invalid: `Facts can be at most ${MAX_TEXT} characters.` };
  return cleaned;
}

/**
 * Trims names and checks types. Names must be unique within each group: `groupOf` says which group a Field is in
 * (an Element's own Fields form one group, and the Fields copied from each Template another).
 */
export function cleanDefinitions<F extends FieldDefinition>(fields: F[], templateIds: Set<number>, groupOf: (f: F) => unknown = () => null): F[] | Invalid {
  const seen = new Set<string>();
  const cleaned: F[] = [];
  for (const field of fields) {
    const name = cleanName(field.name);
    if (isInvalid(name)) return { invalid: `Every field needs a name of at most ${MAX_NAME} characters.` };
    const key = `${String(groupOf(field))}/${nameKey(name)}`;
    if (seen.has(key)) return { invalid: `Two fields can't both be called ${name}.` };
    seen.add(key);
    if (typeof field.type === "object" && !templateIds.has(field.type.template)) return { invalid: `${name} has a template type that isn't in this world.` };
    cleaned.push({ ...field, name });
  }
  return cleaned;
}

/** The values with text trimmed and empty text dropped, or why they don't fit the Field. */
export function cleanValues(field: FieldDefinition, values: Value[], usesTemplate: (elementId: number, templateId: number) => boolean): Value[] | Invalid {
  const { name, type } = field;
  const cleaned = values.map((v) => (typeof v === "string" ? v.trim() : v)).filter((v) => v !== "");
  if (!field.list && cleaned.length > 1) return { invalid: `${name} holds only one value.` };
  for (const v of cleaned) {
    const problem = valueProblem(type, v, usesTemplate);
    if (problem) return { invalid: `${name} ${problem}.` };
  }
  return cleaned;
}

function valueProblem(type: FieldType, v: Value, usesTemplate: (elementId: number, templateId: number) => boolean): string | undefined {
  if (typeof type === "object") {
    return typeof v === "number" && usesTemplate(v, type.template) ? undefined : "must be an element that uses its template";
  }
  switch (type) {
    case "text":
      return typeof v !== "string" ? "must be text" : v.length > MAX_TEXT ? `can be at most ${MAX_TEXT} characters` : undefined;
    case "longText":
      return typeof v !== "string" ? "must be text" : v.length > MAX_LONG_TEXT ? `can be at most ${MAX_LONG_TEXT} characters` : undefined;
    case "integer":
      return Number.isSafeInteger(v) ? undefined : "must be a whole number";
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? undefined : "must be a number";
    case "boolean":
      return typeof v === "boolean" ? undefined : "must be yes or no";
  }
}
