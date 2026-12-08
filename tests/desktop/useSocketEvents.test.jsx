import { render, act } from "@testing-library/react";
import { describe, test, expect, vi, beforeEach } from "vitest";

import { useSocketEvents } from "../../src/hooks/useSocketEvents.js";

/**
 * The `download-done` frame is what tells a row it was only partly fetched, so
 * the fields that say so have to survive the trip onto `downloadedItem` — the
 * ref `SubList` patches its row from. Dropping them there is what would leave
 * the row claiming a download was complete when its subtitles never arrived.
 */

/** A socket stub that records handlers so a test can emit into them. */
function makeSocket() {
  const handlers = new Map();
  return {
    on: vi.fn((event, handler) => handlers.set(event, handler)),
    off: vi.fn((event) => handlers.delete(event)),
    emitTo: (event, payload) => handlers.get(event)?.(payload),
  };
}

let latest;
let socket;

function Harness(overrides = {}) {
  latest = useSocketEvents({
    socket,
    setConnectionId: vi.fn(),
    logout: vi.fn(),
    setSnack: vi.fn(),
    addNotification: vi.fn(),
    updateActiveDownloads: vi.fn(),
    removeActiveDownload: vi.fn(),
    removeFromQueueAndRenumber: vi.fn(),
    clearDownloadState: vi.fn(),
    setQueuePosition: vi.fn(),
    syncQueueFromBackend: vi.fn().mockResolvedValue(null),
    playListUrlRef: { current: "init" },
    setPlayListUrl: vi.fn(),
    setPlayListIndex: vi.fn(),
    setSubListIndex: vi.fn(),
    setReFetchPlaylist: vi.fn(),
    setReFetchSubList: vi.fn(),
    toggleProgressCallBackRef: { current: vi.fn() },
    disableProgressRef: { current: false },
    isMobileRef: { current: false },
    onMobileSlideNeeded: vi.fn(),
    ...overrides,
  });
  return null;
}

beforeEach(() => {
  latest = undefined;
  socket = makeSocket();
});

describe("useSocketEvents (Desktop)", () => {
  test("carries the partial verdict onto the published download", () => {
    render(<Harness />);

    act(() => {
      socket.emitTo("download-done", {
        url: "https://e.com/1",
        title: "Partial Video",
        fileName: "1.mp4",
        saveDirectory: "/downloads",
        partial: true,
        missingExtras: ["subtitles", "thumbnail"],
        reason: "rate-limited",
      });
    });

    expect(latest.downloadedItem.current).toMatchObject({
      url: "https://e.com/1",
      title: "Partial Video",
      partial: true,
      missingExtras: ["subtitles", "thumbnail"],
      reason: "rate-limited",
    });
  });

  test("a finished download refreshes the Unlisted counts, coalesced", () => {
    vi.useFakeTimers();
    try {
      const setReFetchPlaylist = vi.fn();
      render(<Harness setReFetchPlaylist={setReFetchPlaylist} />);
      act(() => {
        socket.emitTo("download-done", { url: "https://e.com/a", title: "A" });
        socket.emitTo("download-done", { url: "https://e.com/b", title: "B" });
      });
      expect(setReFetchPlaylist).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(setReFetchPlaylist).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  test("reports a complete download as not partial", () => {
    render(<Harness />);

    act(() => {
      socket.emitTo("download-done", {
        url: "https://e.com/2",
        title: "Whole Video",
        partial: false,
        missingExtras: null,
        reason: null,
      });
    });

    const item = latest.downloadedItem.current;
    expect(item.partial).toBe(false);
    expect(item.missingExtras).toBeNull();
    expect(item.reason).toBeNull();
  });

  test("a frame without the new fields leaves the verdict empty", () => {
    render(<Harness />);

    act(() => {
      socket.emitTo("download-done", {
        url: "https://e.com/3",
        title: "Old Frame Video",
      });
    });

    const item = latest.downloadedItem.current;
    expect(item.partial).toBe(false);
    expect(item.missingExtras).toBeNull();
    expect(item.reason).toBeNull();
  });

  test("does not navigate away or seek when user is watching a video", () => {
    const setPlayListUrl = vi.fn();
    const setSubListIndex = vi.fn();
    const setReFetchSubList = vi.fn();

    render(
      <Harness
        playListUrlRef={{ current: "None" }}
        videoUrlRef={{ current: "https://e.com/active-video" }}
        setPlayListUrl={setPlayListUrl}
        setSubListIndex={setSubListIndex}
        setReFetchSubList={setReFetchSubList}
      />,
    );

    act(() => {
      socket.emitTo("listing-single-item-complete", {
        url: "https://e.com/new-bot-video",
        title: "New Bot Video",
        seekSubListTo: 42,
      });
    });

    expect(setReFetchSubList).toHaveBeenCalled();
    expect(setPlayListUrl).not.toHaveBeenCalled();
    expect(setSubListIndex).not.toHaveBeenCalled();
  });

  test("a single item finishing does not move you off Unlisted; its Open goes to page 1", () => {
    const setPlayListUrl = vi.fn();
    const setSubListIndex = vi.fn();
    const setReFetchSubList = vi.fn();
    const setSnack = vi.fn();
    const setReFetchPlaylist = vi.fn();

    render(
      <Harness
        playListUrlRef={{ current: "None" }}
        videoUrlRef={{ current: null }}
        setPlayListUrl={setPlayListUrl}
        setSubListIndex={setSubListIndex}
        setReFetchSubList={setReFetchSubList}
        setSnack={setSnack}
        setReFetchPlaylist={setReFetchPlaylist}
      />,
    );

    act(() => {
      socket.emitTo("listing-single-item-complete", {
        url: "https://e.com/new-bot-video",
        title: "New Bot Video",
        seekSubListTo: 25,
      });
    });

    expect(setReFetchSubList).toHaveBeenCalled();
    expect(setPlayListUrl).not.toHaveBeenCalled();
    expect(setSubListIndex).not.toHaveBeenCalled();
    const [message, type, action] = setSnack.mock.calls.at(-1);
    expect([message, type, action.label]).toEqual(["New Bot Video", "success", "Open"]);

    // Unlisted is newest first: the new video is at the top of page 1, not at
    // the page its old oldest-first position (25, page 3 at 10 a page) names.
    act(() => action.onClick());
    expect(setPlayListUrl).toHaveBeenCalledWith("None", { videoPage: 0 });
    expect(setSubListIndex).toHaveBeenCalledWith(0);
    // The Unlisted groups' counts refresh on the playlist token.
    expect(setReFetchPlaylist).toHaveBeenCalled();
  });

  test("the first connection is silent, and a reconnect says so", () => {
    const setSnack = vi.fn();
    render(<Harness setSnack={setSnack} videoUrlRef={{ current: null }} />);
    socket.emit = vi.fn();
    act(() => socket.emitTo("init", { id: "c1", generation: "g1" }));
    expect(setSnack).not.toHaveBeenCalled();
    act(() => socket.emitTo("init", { id: "c2", generation: "g1" }));
    expect(setSnack).toHaveBeenCalledWith("Reconnected to the server", "success");
  });

  test("no connection toast while the player is open", () => {
    const setSnack = vi.fn();
    render(
      <Harness setSnack={setSnack} videoUrlRef={{ current: "https://e.com/v" }} />,
    );
    socket.emit = vi.fn();
    act(() => socket.emitTo("init", { id: "c1", generation: "g1" }));
    act(() => socket.emitTo("init", { id: "c2", generation: "g1" }));
    expect(setSnack).not.toHaveBeenCalled();
  });

  test("handles job-paused by removing active download and syncing queue", () => {
    const removeActiveDownload = vi.fn();
    const syncQueueFromBackend = vi.fn().mockResolvedValue(null);

    render(
      <Harness
        removeActiveDownload={removeActiveDownload}
        syncQueueFromBackend={syncQueueFromBackend}
      />,
    );

    act(() => {
      socket.emitTo("job-paused", {
        type: "download",
        url: "https://e.com/paused-video",
      });
    });

    expect(removeActiveDownload).toHaveBeenCalledWith("https://e.com/paused-video");
    expect(syncQueueFromBackend).toHaveBeenCalled();
  });

  test("handles job-resumed by syncing queue", () => {
    const syncQueueFromBackend = vi.fn().mockResolvedValue(null);

    render(<Harness syncQueueFromBackend={syncQueueFromBackend} />);

    act(() => {
      socket.emitTo("job-resumed", {
        type: "download",
        url: "https://e.com/resumed-video",
      });
    });

    expect(syncQueueFromBackend).toHaveBeenCalled();
  });

  test("handles job-cancelled by removing active download, renumbering, and syncing queue", () => {
    const removeActiveDownload = vi.fn();
    const removeFromQueueAndRenumber = vi.fn();
    const syncQueueFromBackend = vi.fn().mockResolvedValue(null);

    render(
      <Harness
        removeActiveDownload={removeActiveDownload}
        removeFromQueueAndRenumber={removeFromQueueAndRenumber}
        syncQueueFromBackend={syncQueueFromBackend}
      />,
    );

    act(() => {
      socket.emitTo("job-cancelled", {
        type: "download",
        url: "https://e.com/cancelled-video",
      });
    });

    expect(removeActiveDownload).toHaveBeenCalledWith("https://e.com/cancelled-video");
    expect(removeFromQueueAndRenumber).toHaveBeenCalledWith("https://e.com/cancelled-video");
    expect(syncQueueFromBackend).toHaveBeenCalled();
  });
});