import React from "react";
import { act, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import SubList from "../../src/components/SubList.jsx";
import { makeContexts, mockResponse, renderWithContexts } from "../contextHarness.jsx";

describe("SubList Component (Desktop)", () => {
  const mockSubListResponse = {
    count: 3,
    saveDirectory: "/downloads/play_1",
    playlistTitle: "Best Songs Playlist",
    rows: [
      {
        id: "mapping_1",
        positionInPlaylist: 1,
        video_metadatum: {
          videoUrl: "https://youtube.com/watch?v=1",
          title: "Video Song One",
          downloadStatus: true,
          fileName: "v1.mp4",
          saveDirectory: "/downloads/play_1",
        },
      },
      {
        id: "mapping_2",
        positionInPlaylist: 2,
        video_metadatum: {
          videoUrl: "https://youtube.com/watch?v=2",
          title: "Video Song Two",
          downloadStatus: false,
          fileName: "v2.mp4",
          saveDirectory: "/downloads/play_1",
        },
      },
    ],
  };

  const defaultProps = {
    setPlayListUrl: vi.fn(),
    loadedPlayList: "https://youtube.com/playlist?list=best",
    subListIndex: 0,
    setSubListIndex: vi.fn(),
    downloadedItem: { url: null, title: null },
    reFetch: "init_refetch",
    setReFetch: vi.fn(),
    tableContainerHeight: "600px",
    rowsPerPage: 8,
    setRowsPerPage: vi.fn(),
  };

  let contexts;

  const renderSubList = () =>
    renderWithContexts(<SubList {...defaultProps} />, { contexts });

  beforeEach(() => {
    globalThis.fetch = vi.fn();
    contexts = makeContexts({
      download: {
        queueDownloads: vi
          .fn()
          .mockResolvedValue(["https://youtube.com/watch?v=2"]),
      },
    });
    HTMLVideoElement.prototype.load = vi.fn();
    HTMLVideoElement.prototype.pause = vi.fn();
    HTMLVideoElement.prototype.play = vi.fn().mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("fetches and renders sublist items on mount", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(mockSubListResponse));

    renderSubList();

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:8888/ytdiff/getsub",
      expect.objectContaining({
        method: "post",
        body: JSON.stringify({
          start: 0,
          stop: 8,
          sortDownloaded: false,
          query: "",
          url: "https://youtube.com/playlist?list=best",
        }),
      })
    );

    await waitFor(() => {
      expect(screen.getByText("Video Song One")).toBeInTheDocument();
      expect(screen.getByText("Video Song Two")).toBeInTheDocument();
    });
  });

  test("allows selecting items and triggers bulk queue downloads", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(mockSubListResponse));

    renderSubList();

    await waitFor(() => {
      expect(screen.getByText("Video Song Two")).toBeInTheDocument();
    });

    // Checkbox is inside SubListItemCard. Checked matches isSelected
    const checkboxes = screen.getAllByRole("checkbox");
    // 1 header select-all checkbox, plus 2 items checkboxes
    expect(checkboxes.length).toBe(3);

    // Click checkbox for Video Song Two (second item, index 2 in checkboxes array)
    fireEvent.click(checkboxes[2]);

    const downloadFAB = screen.getByRole("button", { name: "download selected" });
    expect(downloadFAB).toBeInTheDocument();
    fireEvent.click(downloadFAB);

    // Wait for selection checkbox to clear (indicating bulk download process is finished)
    await waitFor(() => {
      expect(checkboxes[2].checked).toBe(false);
    });

    expect(contexts.download.queueDownloads).toHaveBeenCalledWith([
      {
        url: "https://youtube.com/watch?v=2",
        playlistUrl: "https://youtube.com/playlist?list=best",
        positionInPlaylist: 2,
      },
    ]);
  });

  test("a card's download icon queues that one video in the open playlist", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(mockSubListResponse));
    renderSubList();
    await screen.findByText("Video Song Two");
    fireEvent.click(screen.getByRole("button", { name: "queue download" }));
    await waitFor(() =>
      expect(contexts.download.queueDownloads).toHaveBeenCalledWith([
        {
          url: "https://youtube.com/watch?v=2",
          playlistUrl: "https://youtube.com/playlist?list=best",
          positionInPlaylist: 2,
        },
      ]),
    );
  });

  test("the list says Per page, and page size 1 is gone", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(mockSubListResponse));
    renderSubList();
    await screen.findByText("Video Song Two");
    expect(screen.getByText("Per page")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("combobox", { name: /per page/i }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent);
    expect(options).toEqual(["8", "16", "32", "64"]);
  });

  test("an unusual page size in an old link still renders", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(mockSubListResponse));
    renderWithContexts(<SubList {...defaultProps} rowsPerPage={1} />, { contexts });
    await screen.findByText("Video Song One");
    expect(screen.getByRole("combobox", { name: /per page/i })).toHaveTextContent("1");
  });

  test("a loading list shows skeletons", async () => {
    let answer;
    globalThis.fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    renderSubList();
    expect((await screen.findAllByTestId("video-skeleton")).length).toBeGreaterThan(0);
    await act(async () => answer(mockResponse(mockSubListResponse)));
    await screen.findByText("Video Song One");
    expect(screen.queryByTestId("video-skeleton")).toBeNull();
  });

  test("an empty playlist says so", async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse({ count: 0, rows: [], saveDirectory: "", playlistTitle: "Empty" }),
    );
    renderSubList();
    expect(await screen.findByText("This playlist has no videos yet.")).toBeInTheDocument();
  });

  test("no results says so and names the search", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(mockSubListResponse));
    renderSubList();
    await screen.findByText("Video Song One");
    globalThis.fetch.mockResolvedValue(
      mockResponse({ count: 0, rows: [], saveDirectory: "", playlistTitle: "x" }),
    );
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText("Best Songs Playlist"), {
      target: { value: "zebra" },
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    vi.useRealTimers();
    expect(await screen.findByText(/No videos match “.*zebra.*”\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull(),
    );
  });
});
