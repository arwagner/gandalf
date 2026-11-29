import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, MAX_NAME, type Element, type ElementFact, type WorldContents } from "../api";
import { useWorld } from "../data";
import { DeleteButton } from "../DeleteButton";
import { FactsEditor, FieldsEditor, fromDraft, toDraft, type DraftField } from "../fieldEditors";
import { FormCard, TextInput } from "../forms";
import { NotFound, WhenLoaded } from "../Layout";

export function NewElementPage() {
  const loaded = useWorld(Number(useParams().worldId));
  return <WhenLoaded loaded={loaded}>{(contents) => <NewElementForm contents={contents} />}</WhenLoaded>;
}

export function EditElementPage() {
  const params = useParams();
  const loaded = useWorld(Number(params.worldId));
  const elementId = Number(params.elementId);

  return (
    <WhenLoaded loaded={loaded}>
      {(contents) => {
        const element = contents.elements.find((e) => e.id === elementId);
        if (!element) return <NotFound what="Element" world={contents.world} />;
        return <ElementForm contents={contents} element={element} />;
      }}
    </WhenLoaded>
  );
}

/** A name and the Templates to start with; the Fields get filled in on the edit page it goes on to. */
function NewElementForm({ contents: { world, templates } }: { contents: WorldContents }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);

  return (
    <FormCard
      title={`New element in ${world.name}`}
      submitLabel="Add element"
      onSubmit={async () => {
        const element = await api.createElement(world.id, name, chosen);
        await navigate(`/worlds/${world.id}/elements/${element.id}/edit`);
      }}
      footer={<Link to={`/worlds/${world.id}`}>Cancel</Link>}
    >
      <TextInput label="Name" value={name} onChange={setName} maxLength={MAX_NAME} />
      {templates.length > 0 && (
        <fieldset className="checkboxes">
          <legend>Templates (optional)</legend>
          {templates.map((t) => (
            <label key={t.id} className="checkbox">
              <input
                type="checkbox"
                checked={chosen.includes(t.id)}
                onChange={(e) => setChosen(e.target.checked ? [...chosen, t.id] : chosen.filter((id) => id !== t.id))}
              />
              {t.name}
            </label>
          ))}
        </fieldset>
      )}
    </FormCard>
  );
}

function ElementForm({ contents: { world, templates, elements }, element }: { contents: WorldContents; element: Element }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState(element);
  const [name, setName] = useState(element.name);
  const [fields, setFields] = useState<DraftField[]>(element.fields.map(toDraft));
  const [facts, setFacts] = useState<ElementFact[]>(element.facts);
  const back = `/worlds/${world.id}`;

  function load(e: Element) {
    setSaved(e);
    setName(e.name);
    setFields(e.fields.map(toDraft));
    setFacts(e.facts);
  }

  const save = () => api.updateElement(world.id, element.id, { name, fields: fields.map(fromDraft), facts });
  const templateName = (id: number) => templates.find((t) => t.id === id)?.name ?? "a template";
  const usersOf = (templateId: number) => elements.filter((e) => (e.id === element.id ? saved : e).templates.includes(templateId));

  return (
    <FormCard
      wide
      title="Edit element"
      submitLabel="Save"
      onSubmit={async () => {
        await save();
        await navigate(back);
      }}
      footer={
        <>
          <Link to={back}>Cancel</Link>
          <DeleteButton
            label="Delete element"
            confirmText={`Delete ${saved.name}? This can't be undone.`}
            onDelete={async () => {
              await api.deleteElement(world.id, element.id);
              await navigate(back);
            }}
          />
        </>
      }
    >
      <TextInput label="Name" value={name} onChange={setName} maxLength={MAX_NAME} />
      <TemplatesEditor
        elementName={saved.name}
        used={saved.templates}
        templates={templates}
        // Changing Templates happens on the server, so save what's been typed first.
        onUse={async (templateId) => {
          await save();
          load(await api.useTemplate(world.id, element.id, templateId));
        }}
        onStopUsing={async (templateId, keep) => {
          await save();
          load(await api.stopUsingTemplate(world.id, element.id, templateId, keep));
        }}
      />
      <FieldsEditor fields={fields} templates={templates} usersOf={usersOf} onChange={setFields} />
      <FactsEditor
        facts={facts}
        blank={() => ({ text: "", from: null })}
        caption={(f) => (f.from === null ? undefined : `From ${templateName(f.from)}`)}
        onChange={setFacts}
      />
    </FormCard>
  );
}

/** The Templates an Element uses, with buttons to start or stop using one. */
function TemplatesEditor({
  elementName,
  used,
  templates,
  onUse,
  onStopUsing,
}: {
  elementName: string;
  used: number[];
  templates: WorldContents["templates"];
  onUse: (templateId: number) => Promise<void>;
  onStopUsing: (templateId: number, keep: boolean) => Promise<void>;
}) {
  const unused = templates.filter((t) => !used.includes(t.id));
  const [toUse, setToUse] = useState("");
  const [stopping, setStopping] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<void>) {
    setError(undefined);
    setBusy(true);
    try {
      await action();
      setStopping(undefined);
      setToUse("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-label="Templates">
      <h2>Templates</h2>
      {used.length === 0 && <p className="muted">Uses no templates.</p>}
      {used.map((id) => {
        const template = templates.find((t) => t.id === id);
        if (!template) return null;
        return (
          <div key={id} className="template-row">
            <span>{template.name}</span>
            {stopping === id ? (
              <span className="stack tight">
                <span>
                  Keep {template.name}'s fields and facts as {elementName}'s own?
                </span>
                <span className="item-buttons">
                  <button type="button" className="secondary" disabled={busy} onClick={() => run(() => onStopUsing(id, true))}>
                    Keep
                  </button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => run(() => onStopUsing(id, false))}>
                    Discard
                  </button>
                  <button type="button" className="link" onClick={() => setStopping(undefined)}>
                    Cancel
                  </button>
                </span>
              </span>
            ) : (
              <button type="button" className="secondary" disabled={busy} onClick={() => setStopping(id)}>
                Stop using {template.name}
              </button>
            )}
          </div>
        );
      })}
      {unused.length > 0 && (
        <div className="value-row">
          <select aria-label="Template to use" value={toUse} onChange={(e) => setToUse(e.target.value)}>
            <option value="">Choose a template…</option>
            {unused.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button type="button" className="secondary" disabled={busy || !toUse} onClick={() => run(() => onUse(Number(toUse)))}>
            Use template
          </button>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
