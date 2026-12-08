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
 * The last summary and channel page this hook was answered with. The panel is
 * unmounted whenever UNLISTED is switched off, so without this every switch
 * back would start from blank counts. Shown only until the next answer.
 *
 * @type {{summary: ?import("../api/generated/apiTypes.js").LibrarySummaryResponse, page: ?{key: string, rows: import("../api/generated/apiTypes.js").GetplayResponse["rows"], count: number}}}
 */
const lastSeen = { summary: null, page: null };

/** Forgets what was last shown. For tests, which share one module. */
export function forgetUnlistedGroups() {
  lastSeen.summary = null;
  lastSeen.page = null;
}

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
  const pageKey = `${start}:${stop}:${query}`;
  // Seeded from what the panel showed last time, so switching back to
  // Unlisted draws its counts and channels at once instead of blank rows.
  const cachedPage = lastSeen.page?.key === pageKey ? lastSeen.page : null;
  /** @type {[?import("../api/generated/apiTypes.js").LibrarySummaryResponse, Function]} */
  const [summary, setSummary] = useState(() => lastSeen.summary);
  const [channels, setChannels] = useState(
    /** @type {import("../api/generated/apiTypes.js").GetplayResponse["rows"]} */ (
      cachedPage?.rows ?? []
    ),
  );
  const [channelCount, setChannelCount] = useState(cachedPage?.count ?? 0);
  const [channelsFailed, setChannelsFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .post("/library/summary", {})
      .then((json) => {
        if (!active) return;
        lastSeen.summary = json;
        setSummary(json);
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
        const rows = json.rows ?? [];
        const count = json.count ?? 0;
        lastSeen.page = { key: `${start}:${stop}:${query}`, rows, count };
        setChannels(rows);
        setChannelCount(count);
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
    lastSeen.page = null;
  }, []);

  return { summary, channels, channelCount, channelsFailed, removeChannel };
}
