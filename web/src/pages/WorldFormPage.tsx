import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, MAX_DESCRIPTION, MAX_NAME, type Element, type World } from "../api";
import { useWorld } from "../data";
import { DeleteButton } from "../DeleteButton";
import { FormCard, TextInput } from "../forms";
import { WhenLoaded } from "../Layout";

export function NewWorldPage() {
  return <WorldForm />;
}

export function EditWorldPage() {
  const loaded = useWorld(Number(useParams().worldId));
  return <WhenLoaded loaded={loaded}>{({ world, elements }) => <WorldForm world={world} elements={elements} />}</WhenLoaded>;
}

function WorldForm({ world, elements = [] }: { world?: World; elements?: Element[] }) {
  const navigate = useNavigate();
  const [name, setName] = useState(world?.name ?? "");
  const [description, setDescription] = useState(world?.description ?? "");
  const back = world ? `/worlds/${world.id}` : "/";

  return (
    <FormCard
      title={world ? "Edit world" : "New world"}
      submitLabel={world ? "Save" : "Create world"}
      onSubmit={async () => {
        const saved = world ? await api.updateWorld(world.id, name, description) : await api.createWorld(name, description);
        await navigate(`/worlds/${saved.id}`);
      }}
      footer={
        <>
          <Link to={back}>Cancel</Link>
          {world && (
            <DeleteButton
              label="Delete world"
              confirmText={`Delete ${world.name}${elements.length ? ` and its ${elements.length} element${elements.length === 1 ? "" : "s"}` : ""}? This can't be undone.`}
              onDelete={async () => {
                await api.deleteWorld(world.id);
                await navigate("/");
              }}
            />
          )}
        </>
      }
    >
      <TextInput label="Name" value={name} onChange={setName} maxLength={MAX_NAME} />
      <label>
        Description (optional)
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={MAX_DESCRIPTION} rows={4} />
      </label>
    </FormCard>
  );
}
