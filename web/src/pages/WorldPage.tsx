import { Link, useParams } from "react-router";
import { api, type Element, type Template } from "../api";
import { useWorld } from "../data";
import { WhenLoaded } from "../Layout";

export function WorldPage() {
  const worldId = Number(useParams().worldId);
  const loaded = useWorld(worldId);

  return (
    <WhenLoaded loaded={loaded}>
      {({ world, templates, elements }) => (
        <div className="stack">
          <Link to="/">← Your worlds</Link>
          <div className="title-row">
            <h1>{world.name}</h1>
            <span className="links">
              <Link to={`/worlds/${world.id}/edit`}>Edit world</Link>
              <a href={api.exportUrl(world.id)} download>
                Download JSON
              </a>
            </span>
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
            groupByTemplate(templates, elements).map(([key, heading, group]) => (
              <section key={key} aria-label={heading}>
                <h3>{heading}</h3>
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

          <div className="title-row">
            <h2>Templates</h2>
            <Link to={`/worlds/${world.id}/templates/new`} className="button">
              Add template
            </Link>
          </div>
          {templates.length === 0 ? (
            <p className="muted">No templates. Add one to describe what a kind of element has, such as a Wizard's power.</p>
          ) : (
            <ul className="list" aria-label="Templates">
              {templates.map((t) => (
                <li key={t.id}>
                  <Link to={`/worlds/${world.id}/templates/${t.id}/edit`}>{t.name}</Link>
                  {t.description && <p className="muted">{t.description}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </WhenLoaded>
  );
}

/**
 * The Templates that have Elements, in Template order, then the Elements using none. An Element appears under every
 * Template it uses. The server already sorts both by name.
 */
function groupByTemplate(templates: Template[], elements: Element[]) {
  const groups = templates.map((t) => [String(t.id), t.name, elements.filter((e) => e.templates.includes(t.id))] as const);
  const unsorted = ["none", "No template", elements.filter((e) => e.templates.length === 0)] as const;
  return [...groups, unsorted].filter(([, , group]) => group.length > 0);
}
