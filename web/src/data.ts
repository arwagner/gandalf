import { useEffect, useState } from "react";
import { api, ApiError, type Element, type World } from "./api";

export type Loaded<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ok"; data: T };

/** Runs `load` whenever `key` changes, discarding answers for an earlier key. */
function useLoaded<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; loaded: Loaded<T> }>();

  useEffect(() => {
    let live = true;
    load().then(
      (data) => live && setState({ key, loaded: { status: "ok", data } }),
      (err: unknown) =>
        live &&
        setState({
          key,
          loaded: { status: "error", message: err instanceof Error ? err.message : "Something went wrong. Try again." },
        }),
    );
    return () => {
      live = false;
    };
    // `load` is a fresh closure every render; `key` says when it would fetch something different.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state?.key === key ? state.loaded : { status: "loading" };
}

export const useWorlds = () => useLoaded("worlds", api.listWorlds);

/** A world and its elements. A worldId that isn't a valid id loads as not found. */
export function useWorld(worldId: number): Loaded<{ world: World; elements: Element[] }> {
  return useLoaded(`world ${worldId}`, () =>
    Number.isInteger(worldId) && worldId > 0 ? api.getWorld(worldId) : Promise.reject(new ApiError(404, "World not found.")),
  );
}
