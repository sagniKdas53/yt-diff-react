import React from "react";
import { screen, fireEvent, waitFor, act, within } from "@testing-library/react";
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import VideoPlayer from "../../src/components/VideoPlayer.jsx";
import { ContextHarness, makeContexts, mockResponse, renderWithContexts } from "../contextHarness.jsx";

describe("VideoPlayer Component (Desktop)", () => {
  const defaultProps = {
    saveDirectory: "/downloads",
    fileName: "video.mp4",
    title: "Testing Video Player Title",
    subTitleFile: "video.vtt",
    onClose: vi.fn(),
    items: [],
    itemCount: 0,
    page: 0,
    start: 0,
    currentPlayerIndex: -1,
    setPage: vi.fn(),
    openPlayer: vi.fn(),
    playlistDirectory: "/downloads",
    thumbUrls: {},
    loadedPlayList: "playlist_1",
    rowsPerPage: 8,
  };

  let contexts;

  const renderPlayer = () =>
    renderWithContexts(<VideoPlayer {...defaultProps} />, { contexts });

  beforeEach(() => {
    contexts = makeContexts();
    globalThis.fetch = vi.fn().mockImplementation((url, options) => {
      const body = options?.body ? JSON.parse(options.body) : {};
      if (options?.method?.toLowerCase() === "post") {
        if (body.fileName === "video.mp4") {
          return Promise.resolve(mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })));
        }
        if (body.fileName === "video.vtt") {
          return Promise.resolve(mockResponse(({ status: "success", signedUrlId: "subtitle_url_123" })));
        }
      } else {
        if (url.includes("subtitle_url_123")) {
          return Promise.resolve(mockResponse("WEBVTT\n\n1\n00:00:00.000 --> 00:00:05.000\nHello World"));
        }
      }
      return Promise.reject(new Error(`Unhandled mock fetch: ${url}`));
    });
    localStorage.clear();
    // Stub HTMLVideoElement prototype functions
    HTMLVideoElement.prototype.load = vi.fn();
    HTMLVideoElement.prototype.pause = vi.fn();
    HTMLVideoElement.prototype.play = vi.fn().mockResolvedValue();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("fetches signed url on mount and loads video", async () => {
    renderPlayer();

    // Should fetch video signed URL
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://localhost:8888/ytdiff/getfile",
      expect.objectContaining({
        method: "post",
        body: JSON.stringify({ saveDirectory: "/downloads", fileName: "video.mp4" }),
      })
    );

    await waitFor(() => {
      const videoEl = screen.queryByTestId("video-element") || document.querySelector("video");
      expect(videoEl).toBeInTheDocument();
      expect(videoEl.src).toContain("signed_url_123");
    });
  });

  test("displays error message if fetching signed URL fails", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(mockResponse(({ message: "Unauthorized access" }), { ok: false, statusText: "Forbidden" }));

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(screen.getByText(/Unauthorized access/i)).toBeInTheDocument();
    });
  });

  // jsdom's `video.error` is a getter that always returns null, so a media
  // error is staged by overriding it on the element before the event fires.
  const failVideo = (video, code) => {
    Object.defineProperty(video, "error", {
      configurable: true,
      get: () => ({ code }),
    });
    fireEvent.error(video);
  };

  // Description and subtitle fetches share `/getfile`, so count by file.
  const mintsOfVideo = () =>
    globalThis.fetch.mock.calls.filter(
      ([url, options]) =>
        String(url).endsWith("/getfile") &&
        options?.method?.toLowerCase() === "post" &&
        JSON.parse(options.body).fileName === "video.mp4",
    ).length;

  test("a file the browser cannot play stops at one retry and says so", async () => {
    renderPlayer();
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    await waitFor(() => expect(mintsOfVideo()).toBe(1));

    failVideo(document.querySelector("video"), 4);
    // The first error spends the one retry: a new URL is minted.
    await waitFor(() => expect(mintsOfVideo()).toBe(2));
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());

    failVideo(document.querySelector("video"), 4);
    expect(
      await screen.findByText("This browser can't play this file"),
    ).toBeInTheDocument();
    expect(document.querySelector("video")).not.toBeInTheDocument();
    expect(mintsOfVideo()).toBe(2);
  });

  const twoRows = [
    {
      video_metadatum: {
        fileName: "video.mp4",
        saveDirectory: "/downloads",
        title: "First",
        downloadStatus: true,
      },
    },
    {
      video_metadatum: {
        fileName: "next.mp4",
        saveDirectory: "/downloads",
        title: "Second",
        downloadStatus: true,
      },
    },
  ];

  const failTwice = async () => {
    await waitFor(() => expect(mintsOfVideo()).toBe(1));
    failVideo(document.querySelector("video"), 4);
    await waitFor(() => expect(mintsOfVideo()).toBe(2));
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    failVideo(document.querySelector("video"), 4);
    await screen.findByText("This browser can't play this file");
  };

  describe("a file that is not on the server", () => {
    // What `/getfile` answers for a row whose file is gone from the disk.
    const refuseMint = (status, message) => {
      globalThis.fetch.mockImplementation((url, options) => {
        if (options?.method?.toLowerCase() === "post") {
          return Promise.resolve(
            mockResponse({ status: "error", message }, { ok: false, status }),
          );
        }
        return Promise.reject(new Error(`Unhandled mock fetch: ${url}`));
      });
    };

    test("gets the failure screen, with one request and nothing that needs a file", async () => {
      refuseMint(400, "File could not be found");
      const openPlayer = vi.fn();
      renderWithContexts(
        <VideoPlayer
          {...defaultProps}
          subTitleFile={null}
          items={twoRows}
          itemCount={2}
          currentPlayerIndex={0}
          openPlayer={openPlayer}
        />,
        { contexts },
      );

      expect(await screen.findByText("This file isn't on the server")).toBeInTheDocument();
      expect(screen.queryByText(/^Error:/)).not.toBeInTheDocument();
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByText(/copy stream link/i)).not.toBeInTheDocument();
      expect(document.querySelector("video")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /play next/i }));
      expect(openPlayer).toHaveBeenCalledWith("/downloads", "next.mp4", "Second", 1, null);
      fireEvent.click(screen.getByRole("button", { name: "Go back" }));
      expect(defaultProps.onClose).toHaveBeenCalled();

      // It is an answer, not a stumble: no retry follows it.
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(mintsOfVideo()).toBe(1);
    });

    test("offers no Play next on the last track", async () => {
      refuseMint(400, "File could not be found");
      renderWithContexts(
        <VideoPlayer
          {...defaultProps}
          subTitleFile={null}
          items={twoRows}
          itemCount={2}
          currentPlayerIndex={1}
          openPlayer={vi.fn()}
        />,
        { contexts },
      );

      await screen.findByText("This file isn't on the server");
      expect(screen.queryByRole("button", { name: /play next/i })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
    });

    test("any other refusal still shows its own message", async () => {
      refuseMint(400, "Invalid request");
      renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, { contexts });

      expect(await screen.findByText(/Invalid request/)).toBeInTheDocument();
      expect(screen.queryByText("This file isn't on the server")).not.toBeInTheDocument();
    });
  });

  test("the failure screen offers Play next only when there is a next video", async () => {
    const { unmount } = renderWithContexts(
      <VideoPlayer {...defaultProps} items={twoRows} itemCount={2} currentPlayerIndex={1} openPlayer={vi.fn()} />,
      { contexts },
    );
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    await failTwice();
    expect(screen.queryByRole("button", { name: /play next/i })).not.toBeInTheDocument();
    unmount();

    globalThis.fetch.mockClear();
    const openPlayer = vi.fn();
    renderWithContexts(
      <VideoPlayer {...defaultProps} items={twoRows} itemCount={2} currentPlayerIndex={0} openPlayer={openPlayer} />,
      { contexts },
    );
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    await failTwice();
    fireEvent.click(screen.getByRole("button", { name: /play next/i }));
    expect(openPlayer).toHaveBeenCalledWith("/downloads", "next.mp4", "Second", 1, null);
  });

  test("the next track starts clean after a failure", async () => {
    globalThis.fetch.mockImplementation((url, options) => {
      const body = options?.body ? JSON.parse(options.body) : {};
      if (options?.method?.toLowerCase() === "post" && /\.mp4$/.test(body.fileName)) {
        return Promise.resolve(
          mockResponse({ status: "success", signedUrlId: `id_${body.fileName}`, expiry: Date.now() + 3600000 }),
        );
      }
      return Promise.reject(new Error(`Unhandled mock fetch: ${url}`));
    });
    const props = { ...defaultProps, subTitleFile: null };
    const { rerender } = renderWithContexts(<VideoPlayer {...props} />, { contexts });
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    await waitFor(() => expect(mintsOfVideo()).toBe(1));
    failVideo(document.querySelector("video"), 4);
    await waitFor(() => expect(mintsOfVideo()).toBe(2));
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    failVideo(document.querySelector("video"), 4);
    await screen.findByText("This browser can't play this file");

    rerender(
      <ContextHarness contexts={contexts}>
        <VideoPlayer {...props} fileName="next.mp4" title="Second" />
      </ContextHarness>,
    );

    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    expect(screen.queryByText("This browser can't play this file")).not.toBeInTheDocument();
    // And its retry budget is a fresh one: the first error is retried.
    const before = globalThis.fetch.mock.calls.length;
    failVideo(document.querySelector("video"), 4);
    await waitFor(() => expect(globalThis.fetch.mock.calls.length).toBeGreaterThan(before));
    expect(screen.queryByText("This browser can't play this file")).not.toBeInTheDocument();
  });

  test("playback that keeps going resets the budget", async () => {
    renderPlayer();
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    await waitFor(() => expect(mintsOfVideo()).toBe(1));
    const video = document.querySelector("video");
    Object.defineProperty(video, "currentTime", { value: 0, writable: true });

    failVideo(video, 4);
    await waitFor(() => expect(mintsOfVideo()).toBe(2));
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());

    // Fifteen seconds of real playback later, the next error is a new problem.
    video.currentTime = 15;
    fireEvent.timeUpdate(video);
    failVideo(video, 4);

    await waitFor(() => expect(mintsOfVideo()).toBe(3));
    expect(screen.queryByText("This browser can't play this file")).not.toBeInTheDocument();
  });

  test("a stall shows a spinner and playing clears it", async () => {
    renderPlayer();
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
    const video = document.querySelector("video");

    fireEvent.waiting(video);
    expect(screen.getByRole("progressbar", { name: "Buffering" })).toBeInTheDocument();

    fireEvent.playing(video);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();

    // A stalled network request clears the same way, and so do the other
    // events that mean data has arrived.
    for (const cleared of ["canPlay", "seeked"]) {
      fireEvent.stalled(video);
      expect(screen.getByRole("progressbar", { name: "Buffering" })).toBeInTheDocument();
      fireEvent[cleared](video);
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    }
  });

  test("the poster is the row's signed thumbnail", async () => {
    renderWithContexts(
      <VideoPlayer
        {...defaultProps}
        items={[
          {
            video_metadatum: {
              fileName: "video.mp4",
              saveDirectory: "/downloads",
              thumbNailFile: "a.jpg",
              downloadStatus: true,
            },
          },
        ]}
        itemCount={1}
        currentPlayerIndex={0}
        thumbUrls={{ "a.jpg": "http://x/thumb" }}
      />,
      { contexts },
    );
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    expect(document.querySelector("video")).toHaveAttribute("poster", "http://x/thumb");
  });

  test("no thumbnail means no poster attribute", async () => {
    renderPlayer();
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
    expect(document.querySelector("video")).not.toHaveAttribute("poster");
  });

  test("leaving fullscreen outside the app updates the icon", async () => {
    // Esc, or a system gesture, ends fullscreen without touching our button.
    HTMLElement.prototype.requestFullscreen = vi.fn().mockResolvedValue();
    Object.defineProperty(document, "fullscreenElement", {
      value: null,
      writable: true,
      configurable: true,
    });
    renderPlayer();
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText("enter fullscreen"));
    document.fullscreenElement = document.body;
    fireEvent(document, new Event("fullscreenchange"));
    expect(screen.getByLabelText("exit fullscreen")).toBeInTheDocument();

    document.fullscreenElement = null;
    fireEvent(document, new Event("fullscreenchange"));
    expect(screen.getByLabelText("enter fullscreen")).toBeInTheDocument();
  });

  describe("lock-screen controls, track shortcuts and Up next", () => {
    const renderTracks = async (index, openPlayer = vi.fn(), extra = {}) => {
      const utils = renderWithContexts(
        <VideoPlayer
          {...defaultProps}
          subTitleFile={null}
          items={twoRows}
          itemCount={2}
          currentPlayerIndex={index}
          openPlayer={openPlayer}
          {...extra}
        />,
        { contexts },
      );
      await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());
      return { ...utils, openPlayer };
    };

    afterEach(() => {
      vi.useRealTimers();
      delete navigator.mediaSession;
      delete globalThis.MediaMetadata;
      delete globalThis.ResizeObserver;
    });

    test("Media Session actions drive the player", async () => {
      const handlers = {};
      navigator.mediaSession = {
        metadata: null,
        setActionHandler: vi.fn((action, handler) => {
          handlers[action] = handler;
        }),
      };
      globalThis.MediaMetadata = class {
        constructor(init) {
          Object.assign(this, init);
        }
      };
      const { openPlayer } = await renderTracks(0);

      expect(navigator.mediaSession.metadata.title).toBe("Testing Video Player Title");
      handlers.nexttrack();
      expect(openPlayer).toHaveBeenCalledWith("/downloads", "next.mp4", "Second", 1, null);

      handlers.pause();
      expect(HTMLVideoElement.prototype.pause).toHaveBeenCalled();
      handlers.play();
      expect(HTMLVideoElement.prototype.play).toHaveBeenCalled();
      const video = document.querySelector("video");
      video.currentTime = 30;
      handlers.seekforward({ seekOffset: 15 });
      expect(video.currentTime).toBe(45);
    });

    test("Media Session lets go of its handlers on unmount", async () => {
      const handlers = {};
      navigator.mediaSession = {
        metadata: null,
        setActionHandler: vi.fn((action, handler) => {
          handlers[action] = handler;
        }),
      };
      const { unmount } = await renderTracks(0);
      expect(handlers.nexttrack).toBeTypeOf("function");
      unmount();
      expect(handlers.nexttrack).toBeNull();
      expect(handlers.play).toBeNull();
    });

    test("no Media Session support is not an error", async () => {
      expect("mediaSession" in navigator).toBe(false);
      await renderTracks(0);
      expect(document.querySelector("video")).toBeInTheDocument();
    });

    test("Shift+N and Shift+P move tracks and do not change speed", async () => {
      const { openPlayer, unmount } = await renderTracks(0);
      fireEvent.keyDown(document, { key: "N", shiftKey: true });
      expect(openPlayer).toHaveBeenCalledWith("/downloads", "next.mp4", "Second", 1, null);
      unmount();

      const second = await renderTracks(1);
      fireEvent.keyDown(document, { key: "P", shiftKey: true });
      expect(second.openPlayer).toHaveBeenCalledWith("/downloads", "video.mp4", "First", 0, null);
      expect(localStorage.getItem("ytdiff_player_rate")).toBeNull();
    });

    test("the end of a video counts down, then plays next", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      const { openPlayer } = await renderTracks(0);
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      });

      fireEvent.ended(document.querySelector("video"));
      expect(screen.getByText("Up next")).toBeInTheDocument();
      expect(
        within(screen.getByText("Up next").parentElement).getByText("Second"),
      ).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(4000);
      });
      expect(openPlayer).not.toHaveBeenCalled();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(openPlayer).toHaveBeenCalledTimes(1);
      expect(openPlayer).toHaveBeenCalledWith("/downloads", "next.mp4", "Second", 1, null);
    });

    test("in Clips, the next video starts at once when one ends", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      const { openPlayer } = await renderTracks(0, vi.fn(), { straightThrough: true });
      fireEvent.ended(document.querySelector("video"));
      expect(screen.queryByText("Up next")).not.toBeInTheDocument();
      expect(openPlayer).toHaveBeenCalledTimes(1);
      expect(openPlayer).toHaveBeenCalledWith("/downloads", "next.mp4", "Second", 1, null);
    });

    test("every other list still counts down", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      const { openPlayer } = await renderTracks(0, vi.fn(), { straightThrough: false });
      fireEvent.ended(document.querySelector("video"));
      expect(screen.getByText("Up next")).toBeInTheDocument();
      expect(openPlayer).not.toHaveBeenCalled();
    });

    test("autoplay off still stops, in Clips too", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "false");
      const { openPlayer } = await renderTracks(0, vi.fn(), { straightThrough: true });
      fireEvent.ended(document.querySelector("video"));
      expect(screen.queryByText("Up next")).not.toBeInTheDocument();
      expect(openPlayer).not.toHaveBeenCalled();
    });

    test("cancelling Up next stays on this video", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      const { openPlayer } = await renderTracks(0);
      vi.useFakeTimers({
        toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
      });

      fireEvent.ended(document.querySelector("video"));
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      act(() => {
        vi.advanceTimersByTime(10000);
      });

      expect(openPlayer).not.toHaveBeenCalled();
      expect(screen.queryByText("Up next")).not.toBeInTheDocument();
    });

    // jsdom does no layout, so how tall the control bar is gets said outright.
    const barHeight = (initial) => {
      let height = initial;
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
        function offsetHeight() {
          return this.dataset.testid === "player-control-bar" ? height : 0;
        },
      );
      return (next) => {
        height = next;
      };
    };
    const upNextBottom = () => screen.getByText("Up next").parentElement.style.bottom;

    test("Up next sits above the control bar, however tall that is", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      await renderTracks(0);
      // A phone's bar wraps to two rows and is far taller than a desktop's.
      barHeight(172);

      fireEvent.ended(document.querySelector("video"));

      expect(upNextBottom()).toBe("188px");
    });

    test("Up next follows the control bar when it changes height", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      let notify;
      globalThis.ResizeObserver = class {
        constructor(callback) {
          notify = callback;
        }
        observe() {}
        disconnect() {}
      };
      await renderTracks(0);
      const setHeight = barHeight(172);
      fireEvent.ended(document.querySelector("video"));
      expect(upNextBottom()).toBe("188px");

      setHeight(110);
      act(() => notify());

      expect(upNextBottom()).toBe("126px");
    });

    test("Up next keeps its standard buttons on a desktop", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      await renderTracks(0);
      fireEvent.ended(document.querySelector("video"));

      const button = screen.getByRole("button", { name: "Play now" });
      expect(parseFloat(window.getComputedStyle(button).minHeight) || 0).toBeLessThan(44);
    });

    test("with nothing after it, the end of a video shows no countdown", async () => {
      localStorage.setItem("ytdiff_player_autoplay", "true");
      await renderTracks(1);
      fireEvent.ended(document.querySelector("video"));
      expect(screen.queryByText("Up next")).not.toBeInTheDocument();
    });
  });

  test("the top bar keeps its standard buttons on a desktop", async () => {
    renderPlayer();
    await waitFor(() => expect(document.querySelector("video")).toBeInTheDocument());

    for (const name of ["go back", "toggle playlist drawer"]) {
      const style = window.getComputedStyle(screen.getByRole("button", { name }));
      expect(parseFloat(style.minWidth) || 0).toBeLessThan(44);
      expect(parseFloat(style.minHeight) || 0).toBeLessThan(44);
    }
    const label = screen.getByRole("checkbox").closest("label");
    expect(parseFloat(window.getComputedStyle(label).minHeight) || 0).toBeLessThan(44);
  });

  test("toggles play/pause states on user trigger", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })));

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument(); // Loader hides
    });

    const playBtn = screen.getByLabelText("play");
    fireEvent.click(playBtn);

    // Since videoRef is mocked, play should be triggered
    expect(HTMLVideoElement.prototype.play).toHaveBeenCalled();
  });

  test("starts at normal speed and applies a chosen rate to the element", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })));

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });

    const video = document.querySelector("video");
    expect(video.playbackRate).toBe(1);

    fireEvent.click(screen.getByLabelText("playback speed"));
    fireEvent.click(screen.getByLabelText("playback speed 1.5x"));

    expect(video.playbackRate).toBe(1.5);
    expect(localStorage.getItem("ytdiff_player_rate")).toBe("1.5");
  });

  test("restores the saved rate on the next video", async () => {
    localStorage.setItem("ytdiff_player_rate", "0.75");
    globalThis.fetch.mockResolvedValueOnce(mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })));

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(document.querySelector("video")).toBeInTheDocument();
    });

    // Applied to the element, not just remembered in state: the element is
    // new for every track and starts at 1.
    expect(document.querySelector("video").playbackRate).toBe(0.75);
    expect(screen.getByLabelText("playback speed")).toHaveTextContent("0.75x");
  });

  test("falls back to normal speed for a saved rate that is not offered", async () => {
    localStorage.setItem("ytdiff_player_rate", "3");
    globalThis.fetch.mockResolvedValueOnce(mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })));

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(document.querySelector("video")).toBeInTheDocument();
    });
    expect(document.querySelector("video").playbackRate).toBe(1);
  });

  test("opens the description and links what it finds in it", async () => {
    const description =
      "Chapters: 00:00 intro, 2:13 the bit you came for\nhttps://example.test/more";

    // A routing mock rather than ordered one-shots: the description costs two
    // requests (mint, then fetch) and their order relative to the player's own
    // mint is not something a test should have to know.
    globalThis.fetch = vi.fn().mockImplementation((url, options) => {
      const body = options?.body ? JSON.parse(options.body) : {};
      if (options?.method?.toLowerCase() === "post") {
        return Promise.resolve(
          mockResponse(
            ({
              status: "success",
              signedUrlId:
                body.fileName === "video.description"
                  ? "desc_url_1"
                  : "signed_url_123",
              expiry: Date.now() + 3600000,
            }),
          ),
        );
      }
      if (url.includes("desc_url_1")) {
        // Plain text, not a JSON envelope: mockResponse serialises, and a
        // quoted description would put a stray quote inside the last URL.
        return Promise.resolve({
          ok: true,
          status: 200,
          text: async () => description,
          json: async () => ({ status: "success" }),
        });
      }
      return Promise.reject(new Error(`Unhandled mock fetch: ${url}`));
    });

    const row = {
      video_metadatum: {
        videoUrl: "https://example.test/v",
        fileName: "video.mp4",
        saveDirectory: "/downloads",
        title: "A video",
        descriptionFile: "video.description",
        downloadStatus: true,
      },
    };

    renderWithContexts(
      <VideoPlayer
        {...defaultProps}
        subTitleFile={null}
        items={[row]}
        currentPlayerIndex={0}
      />,
      { contexts },
    );

    await waitFor(() => {
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByLabelText("show description"));

    const dialog = await screen.findByLabelText("description dialog");
    await waitFor(() => {
      expect(dialog).toHaveTextContent("Chapters:");
    });

    // A link opens out of the player; a timestamp is a seek, which is the
    // chapter list nobody has chapters for.
    const link = dialog.querySelector("a[href='https://example.test/more']");
    expect(link).toHaveAttribute("target", "_blank");
    expect(
      dialog.querySelector("button[aria-label='seek to 2:13']"),
    ).toBeInTheDocument();
  });

  test("offers no description button when the row has no description file", async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
    );

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });

    expect(screen.getByLabelText("show description")).toBeDisabled();
  });

  test("seeks to the position the link named once metadata loads", async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
    );

    renderWithContexts(
      <VideoPlayer {...defaultProps} subTitleFile={null} startAt={90} />,
      { contexts },
    );

    await waitFor(() =>
      expect(document.querySelector("video")).toBeInTheDocument()
    );
    const video = document.querySelector("video");
    fireEvent.loadedMetadata(video);

    expect(video.currentTime).toBe(90);

    // A recovery remint loads the metadata again; re-seeking there would
    // throw the viewer back to the start of what they had just watched past.
    video.currentTime = 200;
    fireEvent.loadedMetadata(video);
    expect(video.currentTime).toBe(200);
  });

  test("starts at the beginning when the link names no position", async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
    );

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() =>
      expect(document.querySelector("video")).toBeInTheDocument()
    );
    const video = document.querySelector("video");
    fireEvent.loadedMetadata(video);

    expect(video.currentTime).toBe(0);
  });

  test("writes the position back when playback pauses", async () => {
    const onStartAtChange = vi.fn();
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
    );

    renderWithContexts(
      <VideoPlayer
        {...defaultProps}
        subTitleFile={null}
        onStartAtChange={onStartAtChange}
      />,
      { contexts },
    );

    await waitFor(() =>
      expect(document.querySelector("video")).toBeInTheDocument()
    );
    const video = document.querySelector("video");
    fireEvent.play(video);
    fireEvent.pause(video);

    expect(onStartAtChange).toHaveBeenCalledWith(0);

    // The same position again is not worth a history entry, so it is not
    // written twice.
    const calls = onStartAtChange.mock.calls.length;
    fireEvent.pause(video);
    expect(onStartAtChange.mock.calls.length).toBe(calls);
  });

  test("marks the chapter boundaries on the seek bar", async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
    );

    renderWithContexts(
      <VideoPlayer
        {...defaultProps}
        subTitleFile={null}
        chapters={[
          { start: 0, end: 45, title: "Opening" },
          { start: 45, end: 132, title: "The part everyone came for" },
          { start: 132, end: 180, title: "Wrap-up" },
        ]}
      />,
      { contexts },
    );

    const video = await waitFor(() => {
      const element = document.querySelector("video");
      expect(element).toBeInTheDocument();
      return element;
    });

    // The seek bar has no length until the file says how long it is, and a
    // mark past the end is not a place anyone can seek to.
    Object.defineProperty(video, "duration", { value: 180, writable: true });
    fireEvent.loadedMetadata(video);

    // One fewer mark than chapters: the first boundary is zero, where the
    // slider already starts.
    await waitFor(() => {
      const marks = document.querySelectorAll(".MuiSlider-mark");
      expect(marks).toHaveLength(2);
      // 45 s and 132 s of a 180 s file, positioned as the fractions of the
      // bar they are.
      // Compared as numbers: jsdom, like browsers, serializes a percentage
      // to six significant digits ("73.3333%"), not the full float.
      const lefts = [...marks].map((mark) => mark.style.left);
      expect(lefts.every((left) => left.endsWith("%"))).toBe(true);
      const [first, second] = lefts.map((left) => parseFloat(left));
      expect(first).toBe(25);
      expect(second).toBeCloseTo((132 / 180) * 100, 3);
    });

    Object.defineProperty(video, "currentTime", { value: 60, writable: true });
    fireEvent.timeUpdate(video);

    await waitFor(() => {
      expect(screen.getByTestId("current-chapter")).toHaveTextContent(
        "The part everyone came for",
      );
    });
  });

  test("seeks when a chapter is clicked in the drawer", async () => {
    globalThis.fetch = vi.fn().mockImplementation((url, options) => {
      const body = options?.body ? JSON.parse(options.body) : {};
      if (options?.method?.toLowerCase() === "post") {
        return Promise.resolve(
          mockResponse(
            ({
              status: "success",
              signedUrlId: "signed_url_123",
              expiry: Date.now() + 3600000,
            }),
          ),
        );
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        text: async () => "WEBVTT\n\n1\n00:00:00.000 --> 00:00:05.000\nHello",
        json: async () => ({ status: "success" }),
      });
    });

    renderWithContexts(
      <VideoPlayer
        {...defaultProps}
        chapters={[
          { start: 0, end: 45, title: "Opening" },
          { start: 45, end: 132, title: "The part everyone came for" },
        ]}
      />,
      { contexts },
    );

    await waitFor(() =>
      expect(document.querySelector("video")).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByLabelText("toggle playlist drawer"));
    fireEvent.click(screen.getByRole("tab", { name: "Chapters" }));
    fireEvent.click(
      screen.getByLabelText("go to chapter The part everyone came for"),
    );

    expect(document.querySelector("video").currentTime).toBe(45);
  });

  test("says no chapter before the first one starts", async () => {
    globalThis.fetch.mockResolvedValueOnce(
      mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
    );

    renderWithContexts(
      <VideoPlayer
        {...defaultProps}
        subTitleFile={null}
        chapters={[{ start: 30, end: 90, title: "Later" }]}
      />,
      { contexts },
    );

    await waitFor(() => {
      expect(document.querySelector("video")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("current-chapter")).toBeNull();
  });

  describe("keyboard shortcuts", () => {
    const renderForKeys = async (props = {}) => {
      globalThis.fetch.mockResolvedValueOnce(
        mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })),
      );
      const utils = renderWithContexts(
        <VideoPlayer {...defaultProps} subTitleFile={null} {...props} />,
        { contexts },
      );
      await waitFor(() =>
        expect(document.querySelector("video")).toBeInTheDocument(),
      );
      return utils;
    };

    beforeEach(() => {
      HTMLElement.prototype.requestFullscreen = vi.fn().mockResolvedValue();
      Object.defineProperty(document, "fullscreenElement", {
        value: null,
        writable: true,
        configurable: true,
      });
    });

    test("space and k play and pause", async () => {
      await renderForKeys();
      const video = document.querySelector("video");

      // jsdom's `paused` is a getter, so the playing state has to be set on
      // the instance for the second keypress to mean "pause".
      Object.defineProperty(video, "paused", {
        value: true,
        configurable: true,
      });
      fireEvent.keyDown(document, { key: " " });
      expect(HTMLVideoElement.prototype.play).toHaveBeenCalled();

      Object.defineProperty(video, "paused", {
        value: false,
        configurable: true,
      });
      fireEvent.keyDown(document, { key: "k" });
      expect(HTMLVideoElement.prototype.pause).toHaveBeenCalled();
    });

    test("the arrows seek and change the volume", async () => {
      await renderForKeys();
      const video = document.querySelector("video");
      video.currentTime = 30;

      fireEvent.keyDown(document, { key: "ArrowRight" });
      expect(video.currentTime).toBe(40);

      fireEvent.keyDown(document, { key: "ArrowLeft" });
      expect(video.currentTime).toBe(30);

      // Volume starts at full, so the first meaningful step is down.
      fireEvent.keyDown(document, { key: "ArrowDown" });
      expect(localStorage.getItem("ytdiff_player_volume")).toBe("0.9");

      fireEvent.keyDown(document, { key: "ArrowUp" });
      expect(localStorage.getItem("ytdiff_player_volume")).toBe("1");
    });

    test("m mutes and f goes full screen", async () => {
      await renderForKeys();

      fireEvent.keyDown(document, { key: "m" });
      expect(localStorage.getItem("ytdiff_player_muted")).toBe("true");

      fireEvent.keyDown(document, { key: "f" });
      expect(HTMLElement.prototype.requestFullscreen).toHaveBeenCalled();
    });

    test("angle brackets step the speed and stop at the ends", async () => {
      await renderForKeys();

      fireEvent.keyDown(document, { key: ">" });
      expect(localStorage.getItem("ytdiff_player_rate")).toBe("1.25");
      fireEvent.keyDown(document, { key: ">" });
      expect(localStorage.getItem("ytdiff_player_rate")).toBe("1.5");
      fireEvent.keyDown(document, { key: "<" });
      fireEvent.keyDown(document, { key: "<" });
      fireEvent.keyDown(document, { key: "<" });
      fireEvent.keyDown(document, { key: "<" });
      fireEvent.keyDown(document, { key: "<" });
      // 0.5x is the slowest there is; it cannot go slower.
      expect(localStorage.getItem("ytdiff_player_rate")).toBe("0.5");
    });

    test("c toggles subtitles only when there are any", async () => {
      await renderForKeys({ subTitleFile: "video.vtt" });
      fireEvent.keyDown(document, { key: "c" });
      expect(localStorage.getItem("ytdiff_player_subtitles")).toBe("false");
    });

    test("a keystroke in a field is the field's, not the player's", async () => {
      await renderForKeys();
      const input = document.createElement("input");
      document.body.appendChild(input);

      fireEvent.keyDown(input, { key: " " });
      fireEvent.keyDown(input, { key: "ArrowRight" });

      expect(HTMLVideoElement.prototype.pause).not.toHaveBeenCalled();
      expect(localStorage.getItem("ytdiff_player_rate")).toBeNull();
      input.remove();
    });
  });

  test("toggles mute setting and saves in localStorage", async () => {
    globalThis.fetch.mockResolvedValueOnce(mockResponse(({ status: "success", signedUrlId: "signed_url_123", expiry: Date.now() + 3600000 })));

    renderWithContexts(<VideoPlayer {...defaultProps} subTitleFile={null} />, {
      contexts,
    });

    await waitFor(() => {
      expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    });

    const muteBtn = screen.getByLabelText("mute volume");
    fireEvent.click(muteBtn);

    expect(localStorage.getItem("ytdiff_player_muted")).toBe("true");
  });
});
