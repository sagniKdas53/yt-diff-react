/**
 * The last page of playlists the playlists table was answered with, and what
 * it asked for. UNLISTED unmounts that table, so without this a switch back
 * would show an empty table until the list came back. The table shows it only
 * while its own request is out, and only when that request is the same one.
 *
 * @type {?{key: string, rows: Array<Object>, count: number}}
 */
let lastPage = null;

/** What a playlists page depends on, as one comparable string. */
export const playlistsPageKey = (start, stop, sort, order, query) =>
  JSON.stringify([start, stop, sort, order, query]);

/** The last page, if it answered `key`; otherwise null. */
export const cachedPlaylistsPage = (key) =>
  lastPage?.key === key ? lastPage : null;

/** Keeps an answer for the next time the table mounts. */
export const rememberPlaylistsPage = (key, rows, count) => {
  lastPage = { key, rows, count };
};

/** Forgets the last page. For tests, which share one module. */
export const forgetPlaylistsPage = () => {
  lastPage = null;
};
