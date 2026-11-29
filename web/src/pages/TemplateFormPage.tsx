import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, MAX_DESCRIPTION, MAX_NAME, type Template, type WorldContents } from "../api";
import { useWorld } from "../data";
import { DeleteButton } from "../DeleteButton";
import { DefinitionsEditor, FactsEditor } from "../fieldEditors";
import { FormCard, TextInput } from "../forms";
import { NotFound, WhenLoaded } from "../Layout";

export function NewTemplatePage() {
  const loaded = useWorld(Number(useParams().worldId));
  return <WhenLoaded loaded={loaded}>{(contents) => <TemplateForm contents={contents} />}</WhenLoaded>;
}

export function EditTemplatePage() {
  const params = useParams();
  const loaded = useWorld(Number(params.worldId));
  const templateId = Number(params.templateId);

  return (
    <WhenLoaded loaded={loaded}>
      {(contents) => {
        const template = contents.templates.find((t) => t.id === templateId);
        if (!template) return <NotFound what="Template" world={contents.world} />;
        return <TemplateForm contents={contents} template={template} />;
      }}
    </WhenLoaded>
  );
}

function TemplateForm({ contents: { world, templates, elements }, template }: { contents: WorldContents; template?: Template }) {
  const navigate = useNavigate();
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [fields, setFields] = useState(template?.fields ?? []);
  // Facts are edited as objects so the editor can be shared with Elements, whose Facts carry where they came from.
  const [facts, setFacts] = useState((template?.facts ?? []).map((text) => ({ text })));
  const back = `/worlds/${world.id}`;
  const users = template ? elements.filter((e) => e.templates.includes(template.id)).length : 0;

  return (
    <FormCard
      wide
      title={template ? "Edit template" : `New template in ${world.name}`}
      submitLabel={template ? "Save" : "Add template"}
      onSubmit={async () => {
        const input = { name, description, fields, facts: facts.map((f) => f.text) };
        if (template) await api.updateTemplate(world.id, template.id, input);
        else await api.createTemplate(world.id, input);
        await navigate(back);
      }}
      footer={
        <>
          <Link to={back}>Cancel</Link>
          {template && (
            <DeleteButton
              label="Delete template"
              confirmText={`Delete ${template.name}?${users ? ` ${users} element${users === 1 ? " uses" : "s use"} it and will keep its fields and facts as their own.` : ""} This can't be undone.`}
              onDelete={async () => {
                await api.deleteTemplate(world.id, template.id);
                await navigate(back);
              }}
            />
          )}
        </>
      }
    >
      {template && <p>Elements that already use this template keep their own copy. Changes here only reach elements that start using it later.</p>}
      <TextInput label="Name" value={name} onChange={setName} maxLength={MAX_NAME} />
      <label>
        Description (optional)
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={MAX_DESCRIPTION} rows={3} />
      </label>
      <DefinitionsEditor fields={fields} templates={templates} onChange={setFields} />
      <FactsEditor facts={facts} blank={() => ({ text: "" })} onChange={setFacts} />
    </FormCard>
  );
}
