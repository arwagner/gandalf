import {
  MAX_LONG_TEXT,
  MAX_NAME,
  MAX_TEXT,
  PRIMITIVE_TYPES,
  type Element,
  type ElementField,
  type FieldDefinition,
  type FieldType,
  type PrimitiveType,
  type Template,
  type Value,
} from "./api";

const PRIMITIVE_LABELS: Record<PrimitiveType, string> = { text: "Text", longText: "Long text", integer: "Integer", number: "Number", boolean: "Yes/No" };

// A <select> holds strings, so a Template type travels as "template:<id>".
const typeKey = (type: FieldType) => (typeof type === "object" ? `template:${type.template}` : type);
const typeFromKey = (key: string): FieldType => (key.startsWith("template:") ? { template: Number(key.slice("template:".length)) } : (key as PrimitiveType));
const sameType = (a: FieldType, b: FieldType) => typeKey(a) === typeKey(b);

/** An Element's Field as the form edits it: every value as the string its input holds. */
export type DraftField = FieldDefinition & { from: number | null; values: string[] };

export const toDraft = (field: ElementField): DraftField => ({ ...field, values: field.values.map(String) });

export function fromDraft(field: DraftField): ElementField {
  const parse = (v: string): Value =>
    typeof field.type === "object" || field.type === "integer" || field.type === "number" ? Number(v) : field.type === "boolean" ? v === "true" : v;
  return { ...field, values: field.values.filter((v) => v.trim() !== "").map(parse) };
}

/** How each Field is labelled: a copied Field whose name clashes with another gets its Template's name in front, as in "Wizard-Power". */
export function displayNames(fields: { name: string; from: number | null }[], templateName: (id: number) => string): string[] {
  const key = (name: string) => name.trim().toLowerCase();
  const counts = new Map<string, number>();
  for (const f of fields) counts.set(key(f.name), (counts.get(key(f.name)) ?? 0) + 1);
  return fields.map((f) => {
    const name = f.name.trim() || "New field";
    return f.from !== null && (counts.get(key(f.name)) ?? 0) > 1 ? `${templateName(f.from)}-${name}` : name;
  });
}

/** `items` with the one at `i` moved by `delta` places. */
export function moved<T>(items: T[], i: number, delta: number): T[] {
  const j = i + delta;
  if (j < 0 || j >= items.length) return items;
  const copy = [...items];
  const [item] = copy.splice(i, 1);
  copy.splice(j, 0, ...(item === undefined ? [] : [item]));
  return copy;
}

const replaced = <T,>(items: T[], i: number, item: T) => items.map((x, k) => (k === i ? item : x));

/** Up, down and remove buttons for one item in an ordered list. */
function ItemButtons({ label, index, count, onMove, onRemove }: { label: string; index: number; count: number; onMove: (delta: number) => void; onRemove: () => void }) {
  return (
    <span className="item-buttons">
      <button type="button" className="small" aria-label={`Move ${label} up`} disabled={index === 0} onClick={() => onMove(-1)}>
        ↑
      </button>
      <button type="button" className="small" aria-label={`Move ${label} down`} disabled={index === count - 1} onClick={() => onMove(1)}>
        ↓
      </button>
      <button type="button" className="small" aria-label={`Remove ${label}`} onClick={onRemove}>
        ✕
      </button>
    </span>
  );
}

/** A Field's name, type and whether it's a list, plus buttons to move or remove it. */
function FieldSettings<F extends FieldDefinition & { values?: string[] }>({
  field,
  label,
  templates,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  field: F;
  label: string;
  templates: Template[];
  index: number;
  count: number;
  onChange: (field: F) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  return (
    <div className="field-settings">
      <label>
        Field name
        <input value={field.name} maxLength={MAX_NAME} onChange={(e) => onChange({ ...field, name: e.target.value })} />
      </label>
      <label>
        Type
        <select
          value={typeKey(field.type)}
          onChange={(e) => {
            const type = typeFromKey(e.target.value);
            // Values of the old type rarely mean anything in the new one.
            onChange({ ...field, type, ...(field.values && !sameType(type, field.type) ? { values: [] } : {}) });
          }}
        >
          {PRIMITIVE_TYPES.map((t) => (
            <option key={t} value={t}>
              {PRIMITIVE_LABELS[t]}
            </option>
          ))}
          {templates.map((t) => (
            <option key={t.id} value={typeKey({ template: t.id })}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <label className="checkbox">
        <input
          type="checkbox"
          checked={field.list}
          onChange={(e) => onChange({ ...field, list: e.target.checked, ...(field.values && !e.target.checked ? { values: field.values.slice(0, 1) } : {}) })}
        />
        List
      </label>
      <ItemButtons label={label} index={index} count={count} onMove={onMove} onRemove={onRemove} />
    </div>
  );
}

/** A Template's Fields: just their settings. */
export function DefinitionsEditor({ fields, templates, onChange }: { fields: FieldDefinition[]; templates: Template[]; onChange: (fields: FieldDefinition[]) => void }) {
  return (
    <section className="stack" aria-label="Fields">
      <h2>Fields</h2>
      {fields.map((field, i) => {
        const label = field.name.trim() || "New field";
        return (
          <fieldset key={i} className="field-box">
            <legend>{label}</legend>
            <FieldSettings
              field={field}
              label={label}
              templates={templates}
              index={i}
              count={fields.length}
              onChange={(f) => onChange(replaced(fields, i, f))}
              onMove={(delta) => onChange(moved(fields, i, delta))}
              onRemove={() => onChange(fields.filter((_, k) => k !== i))}
            />
          </fieldset>
        );
      })}
      <AddButton label="Add field" onClick={() => onChange([...fields, { name: "", type: "text", list: false }])} />
    </section>
  );
}

/** An Element's Fields: their values, with their settings beneath. */
export function FieldsEditor({
  fields,
  templates,
  usersOf,
  onChange,
}: {
  fields: DraftField[];
  templates: Template[];
  /** The Elements a Field of this Template's type can point at. */
  usersOf: (templateId: number) => Element[];
  onChange: (fields: DraftField[]) => void;
}) {
  const templateName = (id: number) => templates.find((t) => t.id === id)?.name ?? "Template";
  const labels = displayNames(fields, templateName);
  return (
    <section className="stack" aria-label="Fields">
      <h2>Fields</h2>
      {fields.map((field, i) => {
        const label = labels[i] ?? "New field";
        return (
          <fieldset key={i} className="field-box">
            <legend>{label}</legend>
            {field.from !== null && <p className="muted small-text">From {templateName(field.from)}</p>}
            <ValuesInput
              field={field}
              label={label}
              options={typeof field.type === "object" ? usersOf(field.type.template) : []}
              onChange={(values) => onChange(replaced(fields, i, { ...field, values }))}
            />
            <FieldSettings
              field={field}
              label={label}
              templates={templates}
              index={i}
              count={fields.length}
              onChange={(f) => onChange(replaced(fields, i, f))}
              onMove={(delta) => onChange(moved(fields, i, delta))}
              onRemove={() => onChange(fields.filter((_, k) => k !== i))}
            />
          </fieldset>
        );
      })}
      <AddButton label="Add field" onClick={() => onChange([...fields, { name: "", type: "text", list: false, from: null, values: [] }])} />
    </section>
  );
}

/** One input per value, or a single input when the Field isn't a list. */
function ValuesInput({ field, label, options, onChange }: { field: DraftField; label: string; options: Element[]; onChange: (values: string[]) => void }) {
  if (!field.list) return <ValueInput type={field.type} label={label} value={field.values[0] ?? ""} options={options} onChange={(v) => onChange([v])} />;
  return (
    <div className="stack tight">
      {field.values.map((value, i) => (
        <div key={i} className="value-row">
          <ValueInput type={field.type} label={`${label} ${i + 1}`} value={value} options={options} onChange={(v) => onChange(replaced(field.values, i, v))} />
          <button type="button" className="small" aria-label={`Remove ${label} ${i + 1}`} onClick={() => onChange(field.values.filter((_, k) => k !== i))}>
            ✕
          </button>
        </div>
      ))}
      <AddButton label={`Add ${label}`} onClick={() => onChange([...field.values, ""])} />
    </div>
  );
}

function ValueInput({ type, label, value, options, onChange }: { type: FieldType; label: string; value: string; options: Element[]; onChange: (value: string) => void }) {
  const change = (e: { target: { value: string } }) => onChange(e.target.value);
  if (typeof type === "object" || type === "boolean") {
    const choices: [string, string][] =
      typeof type === "object"
        ? options.map((e) => [String(e.id), e.name])
        : [
            ["true", "Yes"],
            ["false", "No"],
          ];
    return (
      <select aria-label={label} value={value} onChange={change}>
        <option value="">—</option>
        {choices.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    );
  }
  if (type === "longText") return <textarea aria-label={label} value={value} onChange={change} maxLength={MAX_LONG_TEXT} rows={4} />;
  if (type === "integer" || type === "number") return <input aria-label={label} type="number" step={type === "integer" ? 1 : "any"} value={value} onChange={change} />;
  return <input aria-label={label} value={value} onChange={change} maxLength={MAX_TEXT} />;
}

/** An ordered list of Facts. `caption` says where a Fact came from, if anywhere. */
export function FactsEditor<F extends { text: string }>({
  facts,
  blank,
  caption,
  onChange,
}: {
  facts: F[];
  blank: () => F;
  caption?: (fact: F) => string | undefined;
  onChange: (facts: F[]) => void;
}) {
  return (
    <section className="stack" aria-label="Facts">
      <h2>Facts</h2>
      {facts.map((fact, i) => {
        const label = `Fact ${i + 1}`;
        const note = caption?.(fact);
        return (
          <div key={i} className="fact-row">
            <textarea aria-label={label} value={fact.text} maxLength={MAX_TEXT} rows={2} onChange={(e) => onChange(replaced(facts, i, { ...fact, text: e.target.value }))} />
            <ItemButtons label={label} index={i} count={facts.length} onMove={(delta) => onChange(moved(facts, i, delta))} onRemove={() => onChange(facts.filter((_, k) => k !== i))} />
            {note && <p className="muted small-text">{note}</p>}
          </div>
        );
      })}
      <AddButton label="Add fact" onClick={() => onChange([...facts, blank()])} />
    </section>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="secondary" onClick={onClick}>
      {label}
    </button>
  );
}
