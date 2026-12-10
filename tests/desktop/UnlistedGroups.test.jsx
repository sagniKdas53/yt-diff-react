import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import PlayList from "../../src/components/PlayList.jsx";
import UnlistedGroups from "../../src/components/UnlistedGroups.jsx";
import { UNLISTED } from "../../src/router/routes.js";
import {
  ContextHarness,
  makeContexts,
  mockResponse,
  renderWithContexts,
} from "../contextHarness.jsx";

const SUMMARY = {
  inbox: 22,
  bot: 80,
  clips: 149,
  archive: 366,
  archiveSaved: 45,
  archiveLinks: 321,
  all: 581,
  notSwept: 0,
};

const channel = (n, extra = {}) => ({
  id: n,
  playlistUrl: `auto:yt:chan-${n}`,
  title: `Channel ${n}`,
  monitoringType: "N/A",
  sortOrder: -1,
  kind: "channel",
  origin: "auto",
  kindSetByFiling: true,
  videoCount: 5 + n,
  latestAddedAt: null,
  channelUrl: `https://www.youtube.com/channel/UC${n}`,
  ...extra,
});

/** Answers by path, so the order the two requests go out in doesn't matter. */
function routeFetch({
  summary = SUMMARY,
  channels = [channel(1), channel(2)],
  count,
} = {}) {
  globalThis.fetch = vi.fn(async (url, init) => {
    const path = String(url);
    if (path.endsWith("/library/summary")) {
      return summary instanceof Error
        ? mockResponse({ message: "boom" }, { ok: false, status: 500 })
        : mockResponse(summary);
    }
    if (path.endsWith("/getplay")) {
      const body = JSON.parse(init.body);
      const rows = channels.filter((c) =>
        body.query
          ? c.title.toLowerCase().includes(body.query.toLowerCase())
          : true,
      );
      return mockResponse({ count: count ?? rows.length, rows });
    }
    return mockResponse({});
  });
}

const bodiesFor = (path) =>
  globalThis.fetch.mock.calls
    .filter(([url]) => String(url).endsWith(path))
    .map(([, init]) => JSON.parse(init.body));

const defaultProps = {
  playListUrl: UNLISTED,
  view: null,
  saved: null,
  reFetch: "r1",
  tableContainerHeight: "500px",
  onOpenGroup: vi.fn(),
  onOpenChannel: vi.fn(),
};

describe("UnlistedGroups", () => {
  let contexts;
  const renderGroups = (props = {}) =>
    renderWithContexts(<UnlistedGroups {...defaultProps} {...props} />, {
      contexts,
    });

  beforeEach(() => {
    contexts = makeContexts();
    routeFetch();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the header keeps the playlist table's four columns", async () => {
    renderGroups();
    await screen.findByText("Channel 1");
    const header = screen.getAllByRole("row")[0];
    const cells = within(header).getAllByRole("columnheader");
    expect(cells).toHaveLength(4);
    expect(cells[2]).toHaveTextContent("Videos");
    expect(cells[3]).toHaveTextContent("Load");
    // A channel's video count sits over its Watch select, as a playlist's
    // last-checked time does.
    const row = screen.getByText("Channel 1").closest("tr");
    expect(within(row).getByTestId("group-count")).toHaveTextContent("6");
  });

  test("a remount shows the last counts and channels at once", async () => {
    const first = renderGroups();
    await screen.findByText("Channel 1");
    await waitFor(() =>
      expect(screen.getAllByTestId("group-count")[0]).toHaveTextContent("581"),
    );
    first.unmount();

    // Switching UNLISTED back on: nothing has answered yet.
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    renderGroups();
    expect(screen.getAllByTestId("group-count")[0]).toHaveTextContent("581");
    expect(screen.getByText("Channel 1")).toBeInTheDocument();
  });

  test("the groups list shows six groups then the channels", async () => {
    renderGroups();
    await screen.findByText("Channel 1");
    const labels = screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("cell")[1].textContent);
    expect(labels).toEqual([
      "All unlisted",
      "Inbox",
      "Via bot",
      "Clips",
      "Archive · saved",
      "Archive · links only",
      "Channel 1",
      "Channel 2",
    ]);
  });

  test("each row shows its count", async () => {
    renderGroups();
    await screen.findByText("Channel 2");
    await waitFor(() =>
      expect(
        screen.getAllByTestId("group-count").map((cell) => cell.textContent),
      ).toEqual(["581", "22", "80", "149", "45", "321", "6", "7"]),
    );
  });

  test("the open row's button is the pressed one", async () => {
    renderGroups({ view: "archive", saved: false });
    await screen.findByText("Channel 1");
    const pressed = screen
      .getAllByRole("button", { pressed: true })
      .map((b) => b.getAttribute("aria-label"));
    expect(pressed).toEqual(["List Archive · links only"]);
  });

  test("a channel's row is pressed when that channel is open", async () => {
    renderGroups({ playListUrl: "auto:yt:chan-2" });
    await screen.findByText("Channel 2");
    expect(
      screen.getByRole("button", { name: "List Channel 2" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "List All unlisted" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  test("LIST opens a group with its view and Archive split", async () => {
    const onOpenGroup = vi.fn();
    renderGroups({ onOpenGroup });
    await screen.findByText("Channel 1");
    fireEvent.click(
      screen.getByRole("button", { name: "List Archive · saved" }),
    );
    expect(onOpenGroup).toHaveBeenCalledWith({
      view: "archive",
      saved: true,
      title: "Archive · saved",
    });
    fireEvent.click(screen.getByRole("button", { name: "List Channel 1" }));
    expect(defaultProps.onOpenChannel).toHaveBeenCalledWith(
      "auto:yt:chan-1",
      "Channel 1",
    );
  });

  test("the filter box narrows channels by name", async () => {
    routeFetch({ channels: [channel(1), channel(2, { title: "Cooking" })] });
    renderGroups();
    await screen.findByText("Cooking");
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText("Group or channel"), {
      target: { value: "cook" },
    });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    vi.useRealTimers();
    await waitFor(() => expect(screen.queryByText("Channel 1")).toBeNull());
    expect(screen.getByText("Cooking")).toBeInTheDocument();
    // The groups are not channels: they stay.
    expect(screen.getByText("Inbox")).toBeInTheDocument();
    expect(bodiesFor("/getplay").at(-1)).toMatchObject({
      origin: "auto",
      query: "cook",
      start: 0,
    });
  });

  test("channels page like playlists do", async () => {
    const onPaginationChange = vi.fn();
    routeFetch({ count: 25 });
    renderGroups({ onPaginationChange });
    await screen.findByText("Channel 1");
    fireEvent.click(screen.getByRole("button", { name: /next page/i }));
    await waitFor(() =>
      expect(bodiesFor("/getplay").at(-1)).toMatchObject({
        start: 10,
        stop: 20,
      }),
    );
    expect(onPaginationChange).toHaveBeenCalledWith(1, 10);
  });

  test("searching from a later page puts the route back on page 1", async () => {
    const onPaginationChange = vi.fn();
    routeFetch({ count: 25 });
    renderGroups({ initialPage: 1, onPaginationChange });
    await screen.findByText("Channel 1");
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText("Group or channel"), {
      target: { value: "chan" },
    });
    await act(async () => {
      vi.advanceTimersByTime(600);
    });
    vi.useRealTimers();
    expect(onPaginationChange).toHaveBeenCalledWith(0, 10);
    await waitFor(() =>
      expect(bodiesFor("/getplay").at(-1)).toMatchObject({
        query: "chan",
        start: 0,
      }),
    );
  });

  test("clearing the search from a later page puts the route back on page 1", async () => {
    const onPaginationChange = vi.fn();
    routeFetch({ count: 25 });
    renderGroups({ initialPage: 1, onPaginationChange });
    await screen.findByText("Channel 1");
    fireEvent.change(screen.getByLabelText("Group or channel"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear the filter" }));
    expect(onPaginationChange).toHaveBeenCalledWith(0, 10);
  });

  test("a search on page 1 leaves the route alone", async () => {
    const onPaginationChange = vi.fn();
    renderGroups({ onPaginationChange });
    await screen.findByText("Channel 1");
    fireEvent.change(screen.getByLabelText("Group or channel"), {
      target: { value: "x" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear the filter" }));
    expect(onPaginationChange).not.toHaveBeenCalled();
  });

  test("Back restores the channel page without a remount", async () => {
    routeFetch({ count: 25 });
    const { rerender } = renderGroups({ initialPage: 1 });
    await waitFor(() =>
      expect(bodiesFor("/getplay").at(-1)).toMatchObject({
        start: 10,
        stop: 20,
      }),
    );
    // Wrapped as the first render was, so this is the same list, not a new one.
    rerender(
      <ContextHarness contexts={contexts}>
        <UnlistedGroups {...defaultProps} initialPage={0} />
      </ContextHarness>,
    );
    await waitFor(() =>
      expect(bodiesFor("/getplay").at(-1)).toMatchObject({
        start: 0,
        stop: 10,
      }),
    );
  });

  test("a failed summary shows the rows without counts", async () => {
    routeFetch({ summary: new Error("down") });
    renderGroups();
    await screen.findByText("Channel 1");
    expect(screen.getByText("All unlisted")).toBeInTheDocument();
    const counts = screen
      .getAllByTestId("group-count")
      .map((c) => c.textContent);
    expect(counts.slice(0, 6)).toEqual(["", "", "", "", "", ""]);
  });

  test("with the filing job never run, the groups still list", async () => {
    routeFetch({
      summary: {
        ...SUMMARY,
        inbox: 0,
        bot: 0,
        clips: 0,
        archive: 0,
        archiveSaved: 0,
        archiveLinks: 0,
        notSwept: 581,
      },
      channels: [],
    });
    renderGroups();
    await screen.findByText("All unlisted");
    await waitFor(() =>
      expect(screen.getAllByTestId("group-count")[0].textContent).toBe("581"),
    );
    expect(screen.getAllByRole("row")).toHaveLength(7);
  });

  const rowOf = (text) => screen.getByText(text).closest("tr");

  test("a job-made channel's row has the Watch select, set to N/A", async () => {
    renderGroups();
    await screen.findByText("Channel 1");
    const select = within(rowOf("Channel 1")).getByRole("combobox");
    expect(select).toHaveTextContent("N/A");
    // The groups are not channels: no select on them.
    expect(within(rowOf("Inbox")).queryByRole("combobox")).toBeNull();
  });

  const chooseMode = async (title, mode) => {
    fireEvent.mouseDown(within(rowOf(title)).getByRole("combobox"));
    const listbox = await screen.findByRole("listbox");
    fireEvent.click(within(listbox).getByRole("option", { name: mode }));
  };

  test("choosing a mode asks first, naming the channel", async () => {
    renderGroups();
    await screen.findByText("Channel 1");
    await chooseMode("Channel 1", "Start");
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Watch Channel 1?");
    expect(dialog).toHaveTextContent("The whole channel will be indexed");
    expect(bodiesFor("/channels/monitor")).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(bodiesFor("/channels/monitor")).toHaveLength(0);
    expect(screen.getByText("Channel 1")).toBeInTheDocument();
  });

  test("confirming posts /channels/monitor once with that mode, and the channel leaves this list", async () => {
    renderGroups();
    await screen.findByText("Channel 1");
    await chooseMode("Channel 1", "Full");
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Watch" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByText("Channel 1")).toBeNull());
    expect(bodiesFor("/channels/monitor")).toEqual([
      { playlistUrl: "auto:yt:chan-1", monitoringType: "Full" },
    ]);
    expect(screen.getByText("Channel 2")).toBeInTheDocument();
    expect(contexts.notification.setSnack).toHaveBeenCalledWith(
      expect.stringContaining("Watching Channel 1"),
      "success",
    );
  });

  test("a failed watch keeps the channel and says why", async () => {
    renderGroups();
    await screen.findByText("Channel 1");
    const base = globalThis.fetch.getMockImplementation();
    globalThis.fetch.mockImplementation(async (url, init) =>
      String(url).endsWith("/channels/monitor")
        ? mockResponse(
            { error: "No usable channel URL" },
            { ok: false, status: 400 },
          )
        : base(url, init),
    );
    await chooseMode("Channel 1", "Start");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Watch",
      }),
    );
    await waitFor(() =>
      expect(contexts.notification.setSnack).toHaveBeenCalledWith(
        expect.stringContaining("Couldn't watch Channel 1"),
        "error",
      ),
    );
    expect(screen.getByText("Channel 1")).toBeInTheDocument();
  });

  test("a channel with no stored URL has the select disabled, with a reason", async () => {
    routeFetch({ channels: [channel(1, { channelUrl: null }), channel(2)] });
    renderGroups();
    await screen.findByText("Channel 1");
    const row = rowOf("Channel 1");
    expect(within(row).getByRole("combobox")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(within(row).getByTestId("watch-disabled-reason")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("No channel URL is stored"),
    );
    expect(
      within(rowOf("Channel 2")).getByRole("combobox"),
    ).not.toHaveAttribute("aria-disabled");
  });

  describe("the ⋮ menu", () => {
    const openMenuOf = async (label) => {
      await screen.findByText("Channel 1");
      fireEvent.click(
        screen.getByRole("button", { name: `More options for ${label}` }),
      );
      return screen.findByRole("menu");
    };
    const here = () =>
      `${globalThis.location.origin}${globalThis.location.pathname}${globalThis.location.search}`;

    test("every row has one", async () => {
      renderGroups();
      await screen.findByText("Channel 1");
      expect(
        screen.getAllByRole("button", { name: /^More options for / }),
      ).toHaveLength(8);
    });

    test("a group offers Copy link and Open in new tab only", async () => {
      renderGroups();
      const menu = await openMenuOf("Archive · saved");
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(["Copy link", "Open in new tab"]);
    });

    test("Copy link copies the group's own address", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText },
        configurable: true,
      });
      renderGroups();
      const menu = await openMenuOf("Archive · saved");
      fireEvent.click(within(menu).getByText("Copy link"));
      await waitFor(() =>
        expect(writeText).toHaveBeenCalledWith(
          `${here()}#/unlisted?view=archive&saved=1`,
        ),
      );
      expect(contexts.notification.setSnack).toHaveBeenCalledWith(
        "Copied the link to Archive · saved.",
        "success",
      );
    });

    test("a refused clipboard says so", async () => {
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
        configurable: true,
      });
      renderGroups();
      const menu = await openMenuOf("Inbox");
      fireEvent.click(within(menu).getByText("Copy link"));
      await waitFor(() =>
        expect(contexts.notification.setSnack).toHaveBeenCalledWith(
          "Couldn't copy the link to Inbox.",
          "error",
        ),
      );
    });

    test("a channel opens in a new tab, in Unlisted mode", async () => {
      const open = vi.spyOn(globalThis, "open").mockReturnValue(null);
      renderGroups();
      const menu = await openMenuOf("Channel 1");
      fireEvent.click(within(menu).getByText("Open in new tab"));
      expect(open).toHaveBeenCalledWith(
        `${here()}#/playlist/${encodeURIComponent("auto:yt:chan-1")}?in=unlisted`,
        "_blank",
        "noopener,noreferrer",
      );
      open.mockRestore();
    });

    test("a channel with a stored URL offers its channel page", async () => {
      const open = vi.spyOn(globalThis, "open").mockReturnValue(null);
      renderGroups();
      const menu = await openMenuOf("Channel 2");
      fireEvent.click(within(menu).getByText("Open channel page"));
      expect(open).toHaveBeenCalledWith(
        "https://www.youtube.com/channel/UC2",
        "_blank",
        "noopener,noreferrer",
      );
      open.mockRestore();
    });

    test("a channel with no stored URL has no channel page item", async () => {
      routeFetch({ channels: [channel(1, { channelUrl: null })] });
      renderGroups();
      const menu = await openMenuOf("Channel 1");
      expect(within(menu).queryByText("Open channel page")).toBeNull();
    });
  });

  test("a new reFetch token fetches both again", async () => {
    const { rerender } = renderGroups();
    await screen.findByText("Channel 1");
    const before = globalThis.fetch.mock.calls.length;
    rerender(<UnlistedGroups {...defaultProps} reFetch="r2" />);
    await waitFor(() =>
      expect(globalThis.fetch.mock.calls.length).toBe(before + 2),
    );
  });
});

describe("PlayList in Unlisted mode", () => {
  test("renders the groups, and asks nothing of the playlists list", async () => {
    routeFetch();
    renderWithContexts(
      <PlayList
        setPlayListUrl={vi.fn()}
        playListUrl={UNLISTED}
        reFetch="r"
        setReFetch={vi.fn()}
        setSubListIndex={vi.fn()}
        tableContainerHeight="500px"
        rowsPerPageSubList={8}
        setRowsPerPageSubList={vi.fn()}
        playListIndex={0}
        setPlayListIndex={vi.fn()}
        unlistedMode
        onOpenUnlistedGroup={vi.fn()}
      />,
      { contexts: makeContexts() },
    );
    await screen.findByText("Channel 1");
    for (const body of bodiesFor("/getplay")) {
      expect(body.origin).toBe("auto");
    }
  });

  test("the Add button and the mobile Add hook still open the Add dialog", async () => {
    routeFetch();
    const mobileAddDialogRef = { current: null };
    renderWithContexts(
      <PlayList
        setPlayListUrl={vi.fn()}
        playListUrl={UNLISTED}
        reFetch="r"
        setReFetch={vi.fn()}
        setSubListIndex={vi.fn()}
        tableContainerHeight="500px"
        rowsPerPageSubList={8}
        setRowsPerPageSubList={vi.fn()}
        playListIndex={0}
        setPlayListIndex={vi.fn()}
        mobileAddDialogRef={mobileAddDialogRef}
        unlistedMode
        onOpenUnlistedGroup={vi.fn()}
      />,
      { contexts: makeContexts() },
    );
    await screen.findByText("Channel 1");
    fireEvent.click(screen.getByRole("button", { name: "action" }));
    expect(await screen.findByLabelText("Url List")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(screen.queryByLabelText("Url List")).toBeNull());

    expect(mobileAddDialogRef.current).toBeTypeOf("function");
    act(() => mobileAddDialogRef.current());
    expect(await screen.findByLabelText("Url List")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Url List"), {
      target: { value: "https://example.com/v/1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() =>
      expect(bodiesFor("/list").at(-1)).toMatchObject({
        urlList: ["https://example.com/v/1"],
        monitoringType: "N/A",
      }),
    );
  });
});
