import { Link, useParams } from "react-router";
import { KINDS, type Element } from "../api";
import { useWorld } from "../data";
import { WhenLoaded } from "../Layout";

export function WorldPage() {
  const worldId = Number(useParams().worldId);
  const loaded = useWorld(worldId);

  return (
    <WhenLoaded loaded={loaded}>
      {({ world, elements }) => (
        <div className="stack">
          <Link to="/">← Your worlds</Link>
          <div className="title-row">
            <h1>{world.name}</h1>
            <Link to={`/worlds/${world.id}/edit`}>Edit world</Link>
          </div>
          {world.description && <p className="description">{world.description}</p>}
          <div className="title-row">
            <h2>Elements</h2>
            <Link to={`/worlds/${world.id}/elements/new`} className="button">
              Add element
            </Link>
          </div>
          {elements.length === 0 ? (
            <p className="muted">No elements yet. Add the characters, locations, items and ideas that make up this world.</p>
          ) : (
            groupByKind(elements).map(([kind, group]) => (
              <section key={kind} aria-label={kind}>
                <h3>{kind}</h3>
                <ul className="list">
                  {group.map((e) => (
                    <li key={e.id}>
                      <Link to={`/worlds/${world.id}/elements/${e.id}/edit`}>{e.name}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      )}
    </WhenLoaded>
  );
}

/** The Kinds that have elements, in the fixed Kind order; the server already sorts elements by name. */
function groupByKind(elements: Element[]) {
  return KINDS.map((kind) => [kind, elements.filter((e) => e.kind === kind)] as const).filter(([, group]) => group.length > 0);
}
