import { useEffect, useMemo, useState } from "react";

import { ApiError } from "../api/client.js";

/**
 * What `/getsub` (and `/locate`) need to know about the open Unlisted group,
 * folded to a string so a filter object rebuilt with the same values compares
 * equal. Empty for any list but Unlisted, where the backend rejects them.
 *
 * @param {string} loadedPlayList
 * @param {?string} view
 * @param {?boolean} saved
 * @param {import("../router/routes.js").UnlistedFilter} [filter]
 * @returns {string}
 */
export function unlistedScopeKey(loadedPlayList, view, saved, filter) {
  return loadedPlayList === "None"
    ? JSON.stringify({ view, saved, filter: filter ?? {} })
    : "";
}

/**
 * The request fields a scope key stands for: `view`, and the filters with
 * Archive's `saved` split folded in.
 *
 * @param {string} key - From `unlistedScopeKey`.
 * @returns {Pick<import("../api/generated/apiTypes.js").GetsubRequest, "view" | "filter">}
 */
export function unlistedScopeBody(key) {
  if (!key) return {};
  const parsed = JSON.parse(key);
  const narrowed = { ...parsed.filter };
  if (parsed.saved !== null) narrowed.saved = parsed.saved;
  return {
    ...(parsed.view ? { view: parsed.view } : {}),
    ...(Object.keys(narrowed).length > 0 ? { filter: narrowed } : {}),
  };
}

/**
 * The rows behind one sub-list page.
 *
 * POSTs `/getsub` for the given window, exposing the rows, the total count,
 * and the playlist's own save directory and title. A refusal renders as the
 * single error row the table can show; an abort or a network failure leaves
 * the previous rows on screen.
 *
 * @param {Object} deps
 * @param {import("../api/client.js").ApiClient} deps.api
 * @param {number} deps.start - First row index of the window.
 * @param {number} deps.stop - End (exclusive) row index of the window.
 * @param {boolean} deps.sort - Downloaded-first ordering.
 * @param {string} deps.query - Search query (`title:`, `url:`, `global:`).
 * @param {string} deps.loadedPlayList - Which playlist is open ("None"/"init"
 *   are the pseudo-playlists).
 * @param {string} deps.reFetch - Change-token that forces a re-fetch.
 * @param {?string} [deps.view] - The Unlisted group, when Unlisted is open.
 * @param {?boolean} [deps.saved] - Archive's split: saved only, links only.
 * @param {import("../router/routes.js").UnlistedFilter} [deps.filter] - The
 *   filters on the open Unlisted group.
 * @returns {{
 *   items: Array<Object>,
 *   setItems: (updater: (prev: Array<Object>) => Array<Object>) => void,
 *   itemCount: number,
 *   playlistDirectory: string,
 *   playlistTitle: string,
 *   loading: boolean,
 *   failed: boolean,
 * }} `loading` is true while a request is out; `failed` is true when the
 *   last one did not come back with rows.
 */
export function useSubListRows({
  api,
  start,
  stop,
  sort,
  query,
  loadedPlayList,
  reFetch,
  view = null,
  saved = null,
  filter,
}) {
  const [items, setItems] = useState([]);

  const unlistedKey = unlistedScopeKey(loadedPlayList, view, saved, filter);
  const unlistedBody = useMemo(
    () => unlistedScopeBody(unlistedKey),
    [unlistedKey],
  );
  const [itemCount, setItemCount] = useState(0);
  const [playlistDirectory, setPlaylistDirectory] = useState("init");
  const [playlistTitle, setPlaylistTitle] = useState("");
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Handle initial "init" playlist state, unless doing a global search
    if (loadedPlayList === "init" && !query.startsWith("global:")) {
      // Cleared synchronously so switching to "init" never flashes the
      // previous playlist's rows for one frame.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setItems([]);
      setItemCount(0);
      setPlaylistDirectory("init");
      setPlaylistTitle("");
      setLoading(false);
      setFailed(false);
      return;
    }

    const abortController = new AbortController();
    setLoading(true);

    (async () => {
      try {
        const json_data = await api.post(
          "/getsub",
          {
            start,
            stop,
            sortDownloaded: sort,
            query,
            url: loadedPlayList,
            ...unlistedBody,
          },
          { signal: abortController.signal },
        );

        if (abortController.signal.aborted) return; // Don't update state if component unmounted

        setItems(json_data["rows"]);
        setPlaylistDirectory(json_data["saveDirectory"]);
        setPlaylistTitle(json_data["playlistTitle"] || "");
        // `count` is a number in the contract; the parseInt here was guarding
        // against a string nobody had checked for.
        setItemCount(json_data["count"]);
        setFailed(false);
        setLoading(false);
      } catch (error) {
        // An abort means a newer request owns the flags.
        if (abortController.signal.aborted) return;
        setFailed(true);
        setLoading(false);
        if (error instanceof ApiError) {
          // The table is the only place there is to say this, so the refusal
          // is rendered as the one row it can show.
          setItems([
            {
              positionInPlaylist: 1,
              id: "error-row",
              playlistUrl: loadedPlayList,
              video_metadatum: {
                title: `Error in fetching sub-lists: ${error.status} ${error.message}`,
                videoId: "",
                videoUrl: "",
                downloadStatus: false,
                isAvailable: false,
              },
            },
          ]);
          setItemCount(1);
        }
        // Anything else -- an abort, or the network -- leaves the table showing
        // what it already had.
      }
    })();

    return () => abortController.abort();
  }, [api, start, stop, sort, query, loadedPlayList, reFetch, unlistedBody]);

  return {
    items,
    setItems,
    itemCount,
    playlistDirectory,
    playlistTitle,
    loading,
    failed,
  };
}
