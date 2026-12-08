import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import SubList from "../../src/components/SubList.jsx";
import { NO_FILTER } from "../../src/router/routes.js";
import {
  ContextHarness,
  makeContexts,
  mockResponse,
  renderWithContexts,
} from "../contextHarness.jsx";

const FACETS = {
  saved: { saved: 1, links: 2 },
  sites: [
    { site: "youtube", name: "YouTube", count: 5 },
    { site: "vimeo", name: "Vimeo", count: 2 },
  ],
  years: [{ year: 2024, count: 3 }],
  months: [{ month: 3, count: 2 }],
  lengths: [{ band: "short", count: 4 }],
  creators: [
    { key: "chan-a", name: "Alpha Cooks", count: 3 },
    { key: "chan-b", name: "Beta Builds", count: 1 },
  ],
};

const ROW = {
  id: "m1",
  playlistUrl: "None",
  positionInPlaylist: 1,
  video_metadatum: {
    videoUrl: "https://youtube.com/watch?v=1",
    title: "Loose video",
    downloadStatus: false,
  },
};

/** Answers by path; `empty` makes /getsub return nothing. */
function routeFetch({ empty = false, count = 1 } = {}) {
  globalThis.fetch = vi.fn(async (url, init) => {
    const path = String(url);
    const body = init?.body ? JSON.parse(init.body) : {};
    if (path.endsWith("/library/facets")) {
      const q = (body.creatorQuery ?? "").toLowerCase();
      return mockResponse({
        ...FACETS,
        creators: FACETS.creators.filter((c) =>
          c.name.toLowerCase().includes(q),
        ),
      });
    }
    if (path.endsWith("/locate")) {
      return mockResponse({ page: 3, playlistUrl: "None" });
    }
    if (path.endsWith("/getsub")) {
      return mockResponse(
        empty
          ? { count: 0, rows: [], saveDirectory: "" }
          : { count, rows: [ROW], saveDirectory: "" },
      );
    }
    return mockResponse({});
  });
}

const bodiesFor = (path) =>
  globalThis.fetch.mock.calls
    .filter(([url]) => String(url).endsWith(path))
    .map(([, init]) => JSON.parse(init.body));

const baseProps = {
  setPlayListUrl: vi.fn(),
  loadedPlayList: "None",
  subListIndex: 0,
  setSubListIndex: vi.fn(),
  downloadedItem: { url: null, title: null },
  reFetch: "r1",
  setReFetch: vi.fn(),
  tableContainerHeight: "600px",
  rowsPerPage: 8,
  setRowsPerPage: vi.fn(),
  unlistedView: "clips",
};

/** Holds the filter the way the route does, and records each change. */
function Harness({ onFilter, initialFilter = NO_FILTER, ...props }) {
  const [filter, setFilter] = useState(initialFilter);
  return (
    <SubList
      {...baseProps}
      {...props}
      unlistedFilter={filter}
      setUnlistedFilter={(next) => {
        onFilter(next);
        setFilter(next);
      }}
    />
  );
}

describe("Unlisted filters", () => {
  let contexts;
  let onFilter;
  const originalMatchMedia = window.matchMedia;

  const renderHarness = (props = {}) =>
    renderWithContexts(<Harness onFilter={onFilter} {...props} />, {
      contexts,
    });

  beforeEach(() => {
    contexts = makeContexts();
    onFilter = vi.fn();
    routeFetch();
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.useRealTimers();
  });

  test("filters show only in Unlisted mode", async () => {
    renderWithContexts(
      <SubList
        {...baseProps}
        loadedPlayList="https://youtube.com/playlist?list=x"
        setUnlistedFilter={vi.fn()}
      />,
      { contexts },
    );
    await waitFor(() => expect(bodiesFor("/getsub").length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Site" })).toBeNull();
    expect(bodiesFor("/library/facets")).toHaveLength(0);
  });

  test("the buttons ask the facets for the open group", async () => {
    renderHarness();
    expect(
      await screen.findByRole("button", { name: "Site" }),
    ).toBeInTheDocument();
    for (const name of ["Added", "Length", "Creator"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
    await waitFor(() =>
      expect(bodiesFor("/library/facets").at(-1)).toEqual({ view: "clips" }),
    );
  });

  test("a new reFetch token, as a delete sends, fetches the facets again", async () => {
    const { rerender } = renderHarness();
    await waitFor(() => expect(bodiesFor("/library/facets")).toHaveLength(1));
    rerender(
      <ContextHarness contexts={contexts}>
        <Harness onFilter={onFilter} reFetch="r2" />
      </ContextHarness>,
    );
    await waitFor(() => expect(bodiesFor("/library/facets")).toHaveLength(2));
  });

  test("deleting a video tells the app, so the Unlisted counts refresh", async () => {
    const onLibraryChanged = vi.fn();
    const setReFetch = vi.fn();
    renderHarness({ onLibraryChanged, setReFetch });
    fireEvent.click(
      await screen.findByLabelText("remove video from playlist"),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(onLibraryChanged).toHaveBeenCalledTimes(1));
    expect(bodiesFor("/delsub")).toHaveLength(1);
    // The same token the list itself refetches on.
    expect(onLibraryChanged).toHaveBeenCalledWith(setReFetch.mock.calls[0][0]);
  });

  test("choosing a site refetches with it and resets to page 1", async () => {
    const onPaginationChange = vi.fn();
    renderHarness({ initialPage: 2, onPaginationChange });
    await waitFor(() =>
      expect(bodiesFor("/getsub").at(-1)).toMatchObject({ start: 16 }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Site" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /YouTube/ }));
    expect(onFilter).toHaveBeenLastCalledWith({ site: "youtube" });
    await waitFor(() =>
      expect(bodiesFor("/getsub").at(-1)).toMatchObject({
        view: "clips",
        filter: { site: "youtube" },
        start: 0,
      }),
    );
    expect(onPaginationChange).toHaveBeenLastCalledWith(0, 8);
    expect(
      await screen.findByRole("button", { name: "Site: YouTube" }),
    ).toBeInTheDocument();
  });

  test("the creator menu searches as you type", async () => {
    renderHarness();
    fireEvent.click(await screen.findByRole("button", { name: "Creator" }));
    await screen.findByRole("menuitem", { name: /Beta Builds/ });
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText("Find a creator"), {
      target: { value: "alpha" },
    });
    await act(async () => {
      vi.advanceTimersByTime(400);
    });
    vi.useRealTimers();
    await waitFor(() =>
      expect(bodiesFor("/library/facets").at(-1)).toMatchObject({
        creatorQuery: "alpha",
      }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("menuitem", { name: /Beta Builds/ }),
      ).toBeNull(),
    );
    fireEvent.click(screen.getByRole("menuitem", { name: /Alpha Cooks/ }));
    expect(onFilter).toHaveBeenLastCalledWith({ channel: "chan-a" });
  });

  test("Added can switch to Uploaded, and a month goes with its year", async () => {
    renderHarness();
    fireEvent.click(await screen.findByRole("button", { name: "Added" }));
    const menu = await screen.findByRole("menu");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Uploaded" }));
    expect(onFilter).toHaveBeenLastCalledWith({ dateField: "uploaded" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: /2024/ }));
    expect(onFilter).toHaveBeenLastCalledWith({
      dateField: "uploaded",
      year: 2024,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Mar 2024/ }));
    expect(onFilter).toHaveBeenLastCalledWith({
      dateField: "uploaded",
      year: 2024,
      month: 3,
    });
    await waitFor(() =>
      expect(bodiesFor("/getsub").at(-1)).toMatchObject({
        filter: { dateField: "uploaded", year: 2024, month: 3 },
      }),
    );
  });

  test("Clear removes every filter", async () => {
    renderHarness({ initialFilter: { site: "vimeo", length: "short" } });
    fireEvent.click(await screen.findByRole("button", { name: "Clear" }));
    expect(onFilter).toHaveBeenLastCalledWith(NO_FILTER);
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Clear" })).toBeNull(),
    );
    expect(bodiesFor("/getsub").at(-1).filter).toBeUndefined();
  });

  test("an empty filtered group says so and offers Clear", async () => {
    routeFetch({ empty: true });
    renderHarness({ initialFilter: { length: "short" } });
    expect(
      await screen.findByText("Nothing in this group matches these filters."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onFilter).toHaveBeenLastCalledWith(NO_FILTER);
  });

  test("under 900 px the filters collapse to one Filters button", async () => {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: query.includes("max-width:899.95px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    renderHarness({ initialFilter: { site: "youtube" } });
    const fold = await screen.findByRole("button", { name: "Filters (1)" });
    expect(screen.queryByRole("button", { name: "Length" })).toBeNull();
    fireEvent.click(fold);
    expect(
      await screen.findByRole("button", { name: "Length" }),
    ).toBeInTheDocument();
  });

  test("a video link in a group is located in that group, with its filters", async () => {
    renderHarness({
      unlistedSaved: false,
      unlistedView: "archive",
      initialFilter: { site: "youtube" },
      playerVideoUrl: "https://youtube.com/watch?v=elsewhere",
    });
    await waitFor(() => expect(bodiesFor("/locate").length).toBeGreaterThan(0));
    expect(bodiesFor("/locate")[0]).toEqual({
      videoUrl: "https://youtube.com/watch?v=elsewhere",
      pageSize: 8,
      sortDownloaded: false,
      view: "archive",
      filter: { site: "youtube", saved: false },
    });
  });

  test("returning to a group keeps the page the route restores", async () => {
    // Back from another group restores this group's route, page and all. The
    // list must follow it, not treat the change of group as a fresh start.
    routeFetch({ count: 100 });
    const onPaginationChange = vi.fn();
    const props = {
      ...baseProps,
      unlistedFilter: NO_FILTER,
      setUnlistedFilter: vi.fn(),
      onPaginationChange,
    };
    const { rerender } = renderWithContexts(
      <SubList {...props} unlistedView="bot" subListIndex={0} />,
      { contexts },
    );
    await waitFor(() => expect(bodiesFor("/getsub").length).toBeGreaterThan(0));
    onPaginationChange.mockClear();
    rerender(
      <SubList
        {...props}
        unlistedView="clips"
        subListIndex={16}
        initialPage={2}
      />,
    );
    await waitFor(() =>
      expect(bodiesFor("/getsub").at(-1)).toMatchObject({ view: "clips" }),
    );
    await waitFor(() =>
      expect(onPaginationChange).toHaveBeenLastCalledWith(2, 8),
    );
    expect(onPaginationChange).not.toHaveBeenCalledWith(0, 8);
  });
});
