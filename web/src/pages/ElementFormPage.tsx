import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, KINDS, MAX_NAME, type Element, type Kind, type World } from "../api";
import { useWorld } from "../data";
import { DeleteButton } from "../DeleteButton";
import { Field, FormCard } from "../forms";
import { WhenLoaded } from "../Layout";

export function NewElementPage() {
  const loaded = useWorld(Number(useParams().worldId));
  return <WhenLoaded loaded={loaded}>{({ world }) => <ElementForm world={world} />}</WhenLoaded>;
}

export function EditElementPage() {
  const params = useParams();
  const loaded = useWorld(Number(params.worldId));
  const elementId = Number(params.elementId);

  return (
    <WhenLoaded loaded={loaded}>
      {({ world, elements }) => {
        const element = elements.find((e) => e.id === elementId);
        if (!element) {
          return (
            <div className="stack">
              <p className="error" role="alert">
                Element not found.
              </p>
              <Link to={`/worlds/${world.id}`}>Back to {world.name}</Link>
            </div>
          );
        }
        return <ElementForm world={world} element={element} />;
      }}
    </WhenLoaded>
  );
}

function ElementForm({ world, element }: { world: World; element?: Element }) {
  const navigate = useNavigate();
  const [name, setName] = useState(element?.name ?? "");
  const [kind, setKind] = useState<Kind>(element?.kind ?? "Character");
  const back = `/worlds/${world.id}`;

  return (
    <FormCard
      title={element ? "Edit element" : `New element in ${world.name}`}
      submitLabel={element ? "Save" : "Add element"}
      onSubmit={async () => {
        if (element) await api.updateElement(world.id, element.id, name, kind);
        else await api.createElement(world.id, name, kind);
        await navigate(back);
      }}
      footer={
        <>
          <Link to={back}>Cancel</Link>
          {element && (
            <DeleteButton
              label="Delete element"
              confirmText={`Delete ${element.name}? This can't be undone.`}
              onDelete={async () => {
                await api.deleteElement(world.id, element.id);
                await navigate(back);
              }}
            />
          )}
        </>
      }
    >
      <Field label="Name" value={name} onChange={setName} maxLength={MAX_NAME} />
      <label>
        Kind
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          {KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
    </FormCard>
  );
}
