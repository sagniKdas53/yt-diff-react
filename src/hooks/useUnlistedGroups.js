import { useCallback, useEffect, useState } from "react";

/**
 * The fixed groups, in the order the plan lists them. `count` names the
 * `/library/summary` field each one reads.
 *
 * @type {ReadonlyArray<{key: string, label: string, view: ?string, saved: ?boolean, count: string}>}
 */
export const UNLISTED_GROUPS = Object.freeze([
  { key: "all", label: "All unlisted", view: null, saved: null, count: "all" },
  { key: "inbox", label: "Inbox", view: "inbox", saved: null, count: "inbox" },
  { key: "bot", label: "Via bot", view: "bot", saved: null, count: "bot" },
  { key: "clips", label: "Clips", view: "clips", saved: null, count: "clips" },
  {
    key: "archive-saved",
    label: "Archive · saved",
    view: "archive",
    saved: true,
    count: "archiveSaved",
  },
  {
    key: "archive-links",
    label: "Archive · links only",
    view: "archive",
    saved: false,
    count: "archiveLinks",
  },
]);

/**
 * What the Unlisted groups list shows: the per-group counts and one page of
 * the channels the filing job made.
 *
 * Two requests, `/library/summary` and a paged `/getplay {origin: "auto"}`,
 * made again whenever `reFetch` changes — the same token the socket handlers
 * bump to refresh the playlists list, so both lists follow the same events.
 *
 * A failed summary is not a failed list: the groups are a fixed set, so they
 * still render, only without counts.
 *
 * @param {Object} deps
 * @param {{post: Function}} deps.api
 * @param {string} deps.reFetch
 * @param {number} deps.start - First channel index of the page.
 * @param {number} deps.stop - One past the last.
 * @param {string} deps.query - Narrows channels by name.
 */
export function useUnlistedGroups({ api, reFetch, start, stop, query }) {
  /** @type {[?import("../api/generated/apiTypes.js").LibrarySummaryResponse, Function]} */
  const [summary, setSummary] = useState(null);
  const [channels, setChannels] = useState(
    /** @type {import("../api/generated/apiTypes.js").GetplayResponse["rows"]} */ ([]),
  );
  const [channelCount, setChannelCount] = useState(0);
  const [channelsFailed, setChannelsFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .post("/library/summary", {})
      .then((json) => {
        if (active) setSummary(json);
      })
      .catch(() => {
        if (active) setSummary(null);
      });
    return () => {
      active = false;
    };
  }, [api, reFetch]);

  useEffect(() => {
    let active = true;
    api
      .post("/getplay", { origin: "auto", start, stop, query })
      .then((json) => {
        if (!active) return;
        setChannels(json.rows ?? []);
        setChannelCount(json.count ?? 0);
        setChannelsFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setChannels([]);
        setChannelCount(0);
        setChannelsFailed(true);
      });
    return () => {
      active = false;
    };
  }, [api, reFetch, start, stop, query]);

  /** Drops a channel from the page, once it has become a real playlist. */
  const removeChannel = useCallback((playlistUrl) => {
    setChannels((rows) =>
      rows.filter((row) => row.playlistUrl !== playlistUrl),
    );
    setChannelCount((count) => Math.max(0, count - 1));
  }, []);

  return { summary, channels, channelCount, channelsFailed, removeChannel };
}
