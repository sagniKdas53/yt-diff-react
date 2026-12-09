import { Close as CloseIcon } from "@mui/icons-material";
import MuiAlert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Paper from "@mui/material/Paper";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import Grid from "@mui/material/Unstable_Grid2";
import PropTypes from "prop-types";
import {
  forwardRef,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDependencyLogger } from "../hooks/useDependencyLogger.js";
import { useLatest } from "../hooks/useLatest.js";
import { useIsMobile } from "../hooks/useIsMobile.js";
import { useSocketEvents } from "../hooks/useSocketEvents.js";
import { useNavigate, useRoute } from "../router/RouterProvider.jsx";
import { NO_FILTER, NO_PLAYLIST, UNLISTED } from "../router/routes.js";
import { AuthContext } from "../contexts/AuthContext";
import { SocketContext } from "../contexts/SocketContext";
import { NotificationContext } from "../contexts/NotificationContext";
import { DownloadContext } from "../contexts/DownloadContext";
import ErrorBoundary from "./ErrorBoundary.jsx";

const Navigation = lazy(() => import("./Nav.jsx"));
const PlayList = lazy(() => import("./PlayList.jsx"));
const SubList = lazy(() => import("./SubList.jsx"));
const Login = lazy(() => import("./Login.jsx"));
const Signup = lazy(() => import("./Signup.jsx"));

const themeObj = (theme) =>
  createTheme({
    palette: {
      mode: theme ? "light" : "dark",
      primary: {
        main: theme ? "#455a64" : "#82b1ff",
      },
      secondary: {
        main: theme ? "#5c6bc0" : "#b39ddb",
      },
      success: {
        main: theme ? "#43a047" : "#66bb6a",
      },
      background: {
        default: theme ? "#f5f5f5" : "#121212",
        paper: theme ? "#ffffff" : "#242424",
        menu: theme ? "#eceff1" : "#2e2e2e",
      },
    },
    typography: {
      fontFamily:
        '-apple-system, BlinkMacSystemFont, Roboto, "Segoe UI", Ubuntu, Cantarell, "Liberation Sans", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
      button: {
        fontWeight: 600,
      },
    },
    shape: {
      borderRadius: 8,
    },
    components: {
      MuiButton: {
        styleOverrides: {
          root: {
            transition:
              "background-color 0.15s ease-in-out, box-shadow 0.15s ease-in-out",
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
            boxShadow: theme
              ? "0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)"
              : "0 1px 3px 0 rgb(0 0 0 / 0.4), 0 1px 2px -1px rgb(0 0 0 / 0.4)",
          },
        },
      },
      MuiTableCell: {
        styleOverrides: {
          root: {
            borderBottom: `1px solid ${theme ? "#e0e0e0" : "#333333"}`,
          },
        },
      },
      // Dark surfaces drop MUI's elevation tint (backgroundImage: "none"
      // above), so a dialog would otherwise be the same grey as the tables
      // behind it. It is lifted a step lighter, outlined, and shown over a
      // darker backdrop so it reads as a layer on top of the page.
      MuiDialog: {
        styleOverrides: {
          paper: theme
            ? {}
            : {
                backgroundColor: "#323232",
                border: "1px solid rgba(255, 255, 255, 0.16)",
                boxShadow:
                  "0 12px 40px rgb(0 0 0 / 0.7), 0 4px 12px rgb(0 0 0 / 0.5)",
              },
        },
      },
      MuiBackdrop: {
        styleOverrides: {
          root: theme
            ? {}
            : {
                "&:not(.MuiBackdrop-invisible)": {
                  backgroundColor: "rgba(0, 0, 0, 0.72)",
                },
              },
        },
      },
      MuiFab: {
        styleOverrides: {
          root: {
            boxShadow: "0 3px 8px rgba(0,0,0,0.25)",
            transition: "box-shadow 0.15s ease-in-out",
            "&:hover": {
              boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
            },
          },
        },
      },
    },
  });

/**
 * The snackbar's filled alert.
 *
 * `forwardRef` infers nothing about props from the destructure, so the
 * component's own props are named here — otherwise every one of them is an
 * error where it is read, and passing them from the JSX is another.
 *
 * @typedef {Object} AlertProps
 * @property {import("@mui/material").AlertColor} [severity]
 * @property {import("@mui/material").SxProps} [sx]
 * @property {() => void} [onClose]
 * @property {import("react").ReactNode} [action] - A button shown before
 *   the close button, such as Open.
 * @property {import("react").ReactNode} [children]
 */

/**
 * The severities MUI's `Alert` accepts, as a literal tuple so `PropTypes.oneOf`
 * infers `AlertColor` rather than `string`.
 */
const ALERT_SEVERITIES = /** @type {const} */ ([
  "success",
  "info",
  "warning",
  "error",
]);

/**
 * `forwardRef`'s result does not declare `propTypes`, but React reads one at
 * runtime and eslint's `react/prop-types` requires it — as with the memo'd
 * components elsewhere in the tree.
 *
 * @type {import("react").ForwardRefExoticComponent<AlertProps & import("react").RefAttributes<HTMLDivElement>> & {propTypes?: object}}
 */
const Alert = forwardRef(
  /**
   * @param {AlertProps} props
   * @param {import("react").Ref<HTMLDivElement>} ref
   */
  function Alert({ severity, sx, onClose, action, children }, ref) {
    return (
      <MuiAlert
        elevation={6}
        ref={ref}
        variant="filled"
        severity={severity}
        sx={sx}
        onClose={onClose}
        // MUI shows `action` in place of the close button, so a toast with
        // an action carries its own close button after it.
        action={
          action ? (
            <>
              {action}
              <IconButton
                size="small"
                aria-label="close"
                color="inherit"
                onClick={onClose}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </>
          ) : undefined
        }
      >
        {children}
      </MuiAlert>
    );
  },
);

Alert.propTypes = {
  // `oneOf` over the literal severities, not a bare string: MUI types this
  // prop as `AlertColor`, and a `Requireable<string>` does not satisfy the
  // `Validator<AlertColor>` React declares for it.
  severity: PropTypes.oneOf(ALERT_SEVERITIES),
  sx: PropTypes.object,
  onClose: PropTypes.func,
  // `PropTypes.node` is typed as `ReactNodeLike`, which @types/prop-types
  // still widens with `bigint`; React 18's `ReactNode` does not include it.
  // The validator is the right one at runtime — only the two upstream type
  // packages disagree — so the cast is confined to this seam.
  children:
    /** @type {import("prop-types").Validator<import("react").ReactNode>} */ (
      PropTypes.node
    ),
  action:
    /** @type {import("prop-types").Validator<import("react").ReactNode>} */ (
      PropTypes.node
    ),
};

// Common loader used in Suspense fallbacks
const Loader = () => (
  <Grid container justifyContent="center">
    <CircularProgress color="secondary" />
  </Grid>
);

/**
 * A lazy region: its own error boundary, then its own Suspense.
 *
 * `Suspense` catches the wait, not the failure. Every one of these wraps a
 * dynamic import, and a rejected import is a throw during render — without a
 * boundary inside it, a chunk that 404s after a deploy takes the whole tree
 * down instead of the one panel that could not load. The boundary goes outside
 * `Suspense` because that is where React looks once the lazy promise rejects.
 */
/**
 * A lazy route's boundary pair: an error boundary outside a Suspense fence.
 *
 * Props are named here rather than left to `propTypes` inference, which types
 * `children` as prop-types' own `ReactNodeLike` — a type ordinary JSX elements
 * do not satisfy.
 *
 * @param {{label?: string, children?: import("react").ReactNode}} props
 */
const LazyRegion = ({ label, children }) => (
  <ErrorBoundary compact label={label}>
    <Suspense fallback={<Loader />}>{children}</Suspense>
  </ErrorBoundary>
);

LazyRegion.propTypes = {
  label: PropTypes.string,
  children: PropTypes.node,
};

export default function App() {
  // Auth, transport, messaging and the download queue all live in providers
  // above this component; App is the layout plus the socket event routing that
  // ties them to the playlist views.
  const { token, logout } = useContext(AuthContext);
  const { socket, setConnectionId } = useContext(SocketContext);
  const {
    snackMsg,
    snackSeverity,
    snackAction,
    showSnackbar,
    setSnackVisibility,
    setSnack,
    addNotification,
  } = useContext(NotificationContext);
  const {
    activeDownloads,
    updateActiveDownloads,
    removeActiveDownload,
    removeFromQueueAndRenumber,
    setQueuePosition,
    clearDownloadState,
    syncQueueFromBackend,
  } = useContext(DownloadContext);

  // if it is not set in localStorage value is null, then !! will set as false
  const initialState = !!JSON.parse(localStorage.getItem("ytdiff_theme"));
  // If theme is unset it uses dark mode by default
  const [theme, themeSwitcher] = useState(initialState);

  // signup related state
  const [showSignUp, setShowSignUp] = useState(false);

  // playlist related states
  //
  // Which playlist is open is a location, not component state: it is the one
  // thing a link, a bookmark or the Back button has to be able to name. It is
  // read from the router and written through it, so the URL and the view
  // cannot disagree — there is only the one value.
  const {
    playlistUrl: playListUrl,
    videoUrl: routeVideoUrl,
    playlistPage: routePlaylistPage,
    playlistPageSize: routePlaylistPageSize,
    videoPage: routeVideoPage,
    videoPageSize: routeVideoPageSize,
    startAt: routeStartAt,
    unlistedMode,
    view: routeView,
    saved: routeSaved,
    filter: routeFilter,
  } = useRoute();
  const navigate = useNavigate();

  /**
   * Where the playlists list was when UNLISTED took the left panel over, so
   * pressing it again puts you back on the playlist you had open. Not in the
   * URL: a reload in Unlisted mode has nothing to return to but the start.
   */
  const playlistsRouteRef = useRef(null);

  /**
   * A person clicked something: leave an entry for Back to return to.
   *
   * Opening a different playlist keeps the page the playlist list is on — you
   * picked that row *from* page 26, so throwing you back to page 1 would undo
   * the navigation you just did — but starts the new playlist's videos at
   * their first page, since a position in the previous playlist means nothing
   * in this one. The page size carries over, because that is a preference.
   */
  const setPlayListUrl = useCallback(
    (url) => navigate({ playlistUrl: url, videoUrl: null, videoPage: 0 }),
    [navigate],
  );

  /**
   * Where a toast's Open button goes. The socket handlers no longer move the
   * view by themselves; they offer Open, and pressing it is a navigation the
   * user asked for, so it is a history entry Back returns from.
   */
  const openPlayListUrl = useCallback(
    (url, options = {}) =>
      navigate({
        playlistUrl: url,
        videoUrl: null,
        videoPage: options.videoPage ?? 0,
        // Opening Unlisted from a toast means All unlisted, as the groups
        // list's own row does: a group or filter left over from before would
        // hide the video the toast is about.
        ...(url === UNLISTED
          ? { view: null, saved: null, filter: NO_FILTER }
          : {}),
      }),
    [navigate],
  );

  /**
   * Opens or closes the player, within whatever list is currently open.
   *
   * The position is dropped on the way: a video reached by moving on from the
   * previous one starts at its beginning, and a position belonging to a
   * different video means nothing here.
   */
  const setRouteVideoUrl = useCallback(
    (videoUrl, { replace = false } = {}) =>
      navigate({ videoUrl, startAt: 0 }, { replace }),
    [navigate],
  );

  /**
   * Records where playback has got to.
   *
   * Always a replace: the position is a property of the video you are already
   * watching, not a place you have navigated to, and Back has to keep meaning
   * "close the player" rather than stepping through every ten seconds.
   */
  const setRouteStartAt = useCallback(
    (startAt) => navigate({ startAt }, { replace: true }),
    [navigate],
  );

  /**
   * Records where a list has been paged to.
   *
   * Always a replace. Paging is a refinement of the view you are already in,
   * not somewhere new: if it pushed, Back would walk you through every page
   * you had turned instead of leaving the playlist, which is the one thing
   * Back has to keep meaning.
   */
  const setPlaylistPagination = useCallback(
    (page, pageSize) =>
      navigate(
        { playlistPage: page, playlistPageSize: pageSize },
        { replace: true },
      ),
    [navigate],
  );

  const setVideoPagination = useCallback(
    (page, pageSize) =>
      navigate({ videoPage: page, videoPageSize: pageSize }, { replace: true }),
    [navigate],
  );

  // Both lists page by seeking to an index rather than to a page number, so
  // the route's page reaches them as the index it names. That is why a link
  // to page 26 of the playlist list opens on page 26 rather than on page 1:
  // it feeds the same seek the socket handlers already use, instead of adding
  // a second way for a list to be told where to go.
  const [subListIndex, setSubListIndex] = useState(
    () => routeVideoPage * routeVideoPageSize,
  );
  // this will be used to seek to the latest playlist
  const [playListIndex, setPlayListIndex] = useState(
    () => routePlaylistPage * routePlaylistPageSize,
  );

  useEffect(() => {
    setSubListIndex((prev) => {
      if (Math.floor(prev / routeVideoPageSize) === routeVideoPage) {
        return prev;
      }
      return routeVideoPage * routeVideoPageSize;
    });
  }, [routeVideoPage, routeVideoPageSize]);

  useEffect(() => {
    setPlayListIndex(routePlaylistPage * routePlaylistPageSize);
  }, [routePlaylistPage, routePlaylistPageSize]);
  const [disableProgress, toggleProgress] = useState(false);

  // progress bar and re-fetch state
  // so the basic idea of reFetch is to use the socket to trigger a re-fetch of the playlist
  // and sub-list when an event needs to let the user know that something has changed
  // this is a bit of a hack, but it works, without it the app would need to poll
  // the server for changes, which is not ideal, will fix this later
  const [reFetchPlaylist, setReFetchPlaylist] = useState(Date.now().toString());
  const [reFetchSubList, setReFetchSubList] = useState(Date.now().toString());
  // TODO: Add separate reFetch states for playlist and sub-list to avoid unnecessary fetches
  const [rowsPerPageSubList, setRowsPerPageSubList] = useState(
    () => routeVideoPageSize,
  );

  /**
   * Changing the page size restarts the list from its first page, so the two
   * move together — and the location says so, rather than keeping a page
   * number that the new size has made meaningless.
   */
  const handleSetRowsPerPageSubList = useCallback(
    (size) => {
      setRowsPerPageSubList(size);
      setVideoPagination(0, size);
    },
    [setVideoPagination],
  );

  // Mobile slide navigation state.
  //
  // Which panel is showing follows from the route — a playlist is selected, or
  // it is not — so this is not a second source of truth for it. It lags the
  // route by exactly one slide animation, which is the only reason it is state
  // at all: a panel that is on its way out still has to be rendered.
  const routeShowsVideos = playListUrl !== NO_PLAYLIST;
  const [mobileView, setMobileView] = useState(
    routeShowsVideos ? "videos" : "playlists",
  ); // "playlists" | "videos"
  const [slideDirection, setSlideDirection] = useState("none"); // "in" | "out" | "none"
  const [activePlaylistTitle, setActivePlaylistTitle] = useState("");
  const mobileAddDialogRef = useRef(null); // ref to trigger PlayList's add dialog from SubList

  // Detect mobile — create the theme once and use it throughout
  const appliedTheme = useMemo(() => themeObj(theme), [theme]);
  const isMobile = useIsMobile(appliedTheme);

  // 53px table top, 52 px table pagination, 48 px app bar
  // Table top is included in the table height so no need to subtract it
  const progressBarHeight = 5;
  const appBarHeight = 48;
  const tablePaginationHeight = 52;
  const adjust = tablePaginationHeight + appBarHeight + progressBarHeight;
  // TODO: Analyze if globalThis is better than window
  const [tableContainerHeight, setTableContainerHeight] = useState(
    globalThis.innerHeight - adjust,
  );
  const fullHeight = `${tableContainerHeight + 52}px`;

  useEffect(() => {
    function handleResize() {
      setTableContainerHeight(globalThis.innerHeight - adjust);
    }
    globalThis.addEventListener("resize", handleResize);
    return () => globalThis.removeEventListener("resize", handleResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleProgressCallBack = useCallback(
    (next) => toggleProgress(next),
    [],
  );

  // --- Refs to avoid stale closures ---
  // The socket handlers register once per connection and must not
  // re-subscribe, so anything they read has to reach them through a box rather
  // than through the closure they were registered in. `useLatest` is that box;
  // see its own note for why it writes during render.
  //
  // Only for values that actually change between renders; the callbacks the
  // providers hand out are already stable.
  const playListUrlRef = useLatest(playListUrl);
  const videoUrlRef = useLatest(routeVideoUrl);
  const disableProgressRef = useLatest(disableProgress);
  const toggleProgressCallBackRef = useLatest(toggleProgressCallBack);
  const isMobileRef = useLatest(isMobile);

  // The socket handlers used to switch the mobile panel themselves. They no
  // longer have to: they set the playlist, the playlist is the route, and the
  // effect below slides whichever panel that implies. What is left for them to
  // say is the title, which the route does not carry.
  const slideInMobileVideosPanel = (title) =>
    setActivePlaylistTitle(title || "");

  // Every socket event the app reacts to, and the state they own: the listing
  // counter and batch-reindex tracker that drive the progress bar, and the
  // last-downloaded item the sublist patches itself with.
  const { activeListingCount, batchReindex, downloadedItem } = useSocketEvents({
    socket,
    setConnectionId,
    logout,
    setSnack,
    addNotification,
    updateActiveDownloads,
    removeActiveDownload,
    removeFromQueueAndRenumber,
    clearDownloadState,
    setQueuePosition,
    syncQueueFromBackend,
    videoUrlRef,
    playListUrlRef,
    // Only the toasts' Open buttons call this: see `openPlayListUrl`.
    setPlayListUrl: openPlayListUrl,
    setPlayListIndex,
    setSubListIndex,
    setReFetchPlaylist,
    setReFetchSubList,
    toggleProgressCallBackRef,
    disableProgressRef,
    isMobileRef,
    onMobileSlideNeeded: slideInMobileVideosPanel,
  });

  useDependencyLogger(
    {
      socket,
      reFetchPlaylist,
      reFetchSubList,
      token,
      playListUrl,
      subListIndex,
      playListIndex,
    },
    "App",
  );

  // Derive average progress and indeterminate state from active downloads and listings
  const { calculatedProgress, isActuallyIndeterminate } = useMemo(() => {
    // A batch re-index knows its own denominator, so it can drive a real
    // determinate bar instead of the indeterminate one listings normally get.
    if (batchReindex.active && batchReindex.total > 0) {
      const done = batchReindex.completed + batchReindex.failed;
      return {
        calculatedProgress: (done / batchReindex.total) * 100,
        isActuallyIndeterminate: false,
      };
    }

    const keys = Object.keys(activeDownloads).filter(
      (k) => k !== "unknown" && k !== "listing",
    );
    let validCount = 0;
    const total = keys.reduce((acc, key) => {
      const val = Reflect.get(activeDownloads, key);
      if (!isNaN(val) && val <= 100) {
        validCount++;
        return acc + val;
      }
      return acc;
    }, 0);
    const progress = validCount > 0 ? total / validCount : 0;
    const values = keys
      .map((k) => Reflect.get(activeDownloads, k))
      .filter((v) => !isNaN(v));
    const allDownloadsWaiting =
      keys.length > 0 &&
      values.length > 0 &&
      values.every((v) => v >= 101 || v === 0);
    // Indeterminate when: listings are running with no active downloads, or all downloads are still queued/waiting
    const isIndet =
      (activeListingCount > 0 && keys.length === 0) || allDownloadsWaiting;
    return { calculatedProgress: progress, isActuallyIndeterminate: isIndet };
  }, [activeDownloads, activeListingCount, batchReindex]);

  // UI renders
  // renders login/signup grid
  const renderAuth = () => (
    <Grid container spacing={0}>
      {/* left spacer */}
      <Grid
        xl={4}
        lg={4}
        md={2}
        sm={12}
        xs={12}
        sx={{
          height: fullHeight,
          display: { xs: "none", sm: "none", md: "block" },
          m: 0,
          p: 0,
        }}
      />
      {/* login/signup */}
      <Grid
        xl={4}
        lg={4}
        md={8}
        sm={12}
        xs={12}
        sx={{ height: fullHeight, m: 0, p: 0 }}
      >
        <LazyRegion label="The sign-in form">
          {showSignUp ? (
            <Signup height={fullHeight} toggleSignUpComponent={setShowSignUp} />
          ) : (
            <Login height={fullHeight} toggleSignUpComponent={setShowSignUp} />
          )}
        </LazyRegion>
      </Grid>
      {/* right spacer */}
      <Grid
        xl={4}
        lg={4}
        md={2}
        sm={12}
        xs={12}
        sx={{
          height: fullHeight,
          display: { xs: "none", sm: "none", md: "block" },
          m: 0,
          p: 0,
        }}
      />
    </Grid>
  );

  /**
   * Plays the slide the route implies.
   *
   * Driving the animation from the route rather than from the tap is what
   * makes the browser's own Back gesture work on mobile: it arrives here as an
   * ordinary route change and slides out exactly as the in-app arrow does.
   * Sliding out is the asymmetric half — the outgoing panel has to stay
   * mounted until its animation finishes, which is why `mobileView` trails the
   * route instead of being read straight off it.
   */
  useEffect(() => {
    if (!isMobile) return undefined;

    if (routeShowsVideos && mobileView !== "videos") {
      setSlideDirection("in");
      setMobileView("videos");
      return undefined;
    }

    if (!routeShowsVideos && mobileView === "videos") {
      setSlideDirection("out");
      const timer = setTimeout(() => {
        setMobileView("playlists");
        setSlideDirection("none");
      }, 220);
      return () => clearTimeout(timer);
    }

    return undefined;
  }, [isMobile, routeShowsVideos, mobileView]);

  // Mobile navigation handlers
  const handleMobileLoadPlaylist = useCallback(
    (url, title) => {
      setSubListIndex(0);
      setActivePlaylistTitle(title || "");
      setPlayListUrl(url);
    },
    [setPlayListUrl],
  );

  // Back is "no playlist selected", which is a location like any other — so
  // the in-app arrow and the browser's own Back button end up in the same
  // place by the same route change.
  const handleMobileBack = useCallback(() => {
    setPlayListUrl(NO_PLAYLIST);
  }, [setPlayListUrl]);

  const handleMobileOpenAddDialog = useCallback(() => {
    if (mobileAddDialogRef.current) {
      mobileAddDialogRef.current();
    }
  }, []);

  /**
   * UNLISTED swaps the left panel between the playlists and the Unlisted
   * groups. Going in opens All unlisted beside the groups (on a phone, the
   * groups are the first screen, as the playlists are); coming out returns to
   * the playlist that was open before.
   */
  const toggleUnlisted = useCallback(() => {
    if (unlistedMode) {
      const back = playlistsRouteRef.current;
      playlistsRouteRef.current = null;
      if (isMobile) setActivePlaylistTitle("");
      navigate({
        playlistUrl: NO_PLAYLIST,
        videoUrl: null,
        playlistPage: 0,
        videoPage: 0,
        ...back,
        startAt: 0,
        unlistedMode: false,
        view: null,
        saved: null,
        filter: NO_FILTER,
      });
      return;
    }
    playlistsRouteRef.current = {
      playlistUrl: playListUrl,
      playlistPage: routePlaylistPage,
      playlistPageSize: routePlaylistPageSize,
      videoPage: routeVideoPage,
      videoPageSize: routeVideoPageSize,
    };
    setSubListIndex(0);
    if (isMobile) setActivePlaylistTitle("");
    navigate({
      playlistUrl: isMobile ? NO_PLAYLIST : UNLISTED,
      videoUrl: null,
      startAt: 0,
      playlistPage: 0,
      videoPage: 0,
      unlistedMode: true,
      view: null,
      saved: null,
      filter: NO_FILTER,
    });
  }, [
    unlistedMode,
    isMobile,
    navigate,
    playListUrl,
    routePlaylistPage,
    routePlaylistPageSize,
    routeVideoPage,
    routeVideoPageSize,
  ]);

  // Nav's setter. The mobile branch it used to carry is gone — sliding follows
  // the route now — leaving only the title, which the route cannot supply.
  // UNLISTED is the mode switch above, not a playlist.
  const handleNavSetPlayListUrl = useCallback(
    (url) => {
      if (url === UNLISTED) {
        toggleUnlisted();
      } else if (isMobile) {
        handleMobileLoadPlaylist(url, "");
      } else {
        setPlayListUrl(url);
      }
    },
    [isMobile, handleMobileLoadPlaylist, setPlayListUrl, toggleUnlisted],
  );

  /**
   * Opens one of the Unlisted groups: All unlisted (`view` null), one of the
   * filing job's views, or Archive's saved or links-only half. Its filters
   * start clear, since a filter chosen for one group means little in another.
   */
  const openUnlistedGroup = useCallback(
    ({ view = null, saved = null, title = "" }) => {
      setSubListIndex(0);
      if (isMobile) setActivePlaylistTitle(title);
      navigate({
        playlistUrl: UNLISTED,
        videoUrl: null,
        startAt: 0,
        videoPage: 0,
        view,
        saved,
        filter: NO_FILTER,
      });
    },
    [isMobile, navigate],
  );

  /** Narrows the open Unlisted group. Back steps over filter changes. */
  const setUnlistedFilter = useCallback(
    (filter) => {
      setSubListIndex(0);
      navigate({ filter, videoPage: 0, videoUrl: null }, { replace: true });
    },
    [navigate],
  );

  const playListProps = {
    playListUrl,
    setPlayListUrl,
    playListIndex,
    setPlayListIndex,
    disableButtons: false,
    reFetch: reFetchPlaylist,
    setReFetch: setReFetchPlaylist,
    setSubListIndex,
    tableContainerHeight: `${tableContainerHeight}px`,
    rowsPerPageSubList,
    setRowsPerPageSubList: handleSetRowsPerPageSubList,
    initialPage: routePlaylistPage,
    initialRowsPerPage: routePlaylistPageSize,
    onPaginationChange: setPlaylistPagination,
    unlistedMode,
    unlistedView: routeView,
    unlistedSaved: routeSaved,
    onOpenUnlistedGroup: openUnlistedGroup,
  };

  const subListProps = {
    loadedPlayList: playListUrl,
    setPlayListUrl,
    subListIndex,
    setSubListIndex,
    downloadedItem: downloadedItem.current,
    reFetch: reFetchSubList,
    setReFetch: setReFetchSubList,
    tableContainerHeight: `${tableContainerHeight}px`,
    rowsPerPage: rowsPerPageSubList,
    setRowsPerPage: handleSetRowsPerPageSubList,
    playerVideoUrl: routeVideoUrl,
    setPlayerVideoUrl: setRouteVideoUrl,
    playerStartAt: routeStartAt,
    setPlayerStartAt: setRouteStartAt,
    initialPage: routeVideoPage,
    onPaginationChange: setVideoPagination,
    unlistedView: routeView,
    unlistedSaved: routeSaved,
    unlistedFilter: routeFilter,
    setUnlistedFilter,
    onLibraryChanged: setReFetchPlaylist,
  };

  // renders mobile main with slide navigation
  const renderMobileMain = () => (
    <Box className="mobile-slide-container" sx={{ height: fullHeight }}>
      {/* Panel 1: Playlists — always rendered, sits behind */}
      <Box
        className="mobile-panel mobile-panel-playlist"
        sx={{ display: "flex", flexDirection: "column" }}
      >
        <LazyRegion label="The playlist list">
          <PlayList
            {...playListProps}
            isMobile
            onMobileLoad={handleMobileLoadPlaylist}
            mobileAddDialogRef={mobileAddDialogRef}
          />
        </LazyRegion>
      </Box>

      {/* Panel 2: Videos — slides in/out */}
      {mobileView === "videos" && (
        <Box
          className={`mobile-panel mobile-panel-videos ${slideDirection === "in" ? "slide-in" : ""} ${slideDirection === "out" ? "slide-out" : ""}`}
          sx={{
            display: "flex",
            flexDirection: "column",
            bgcolor: "background.default",
          }}
        >
          <LazyRegion label="The video list">
            <SubList
              {...subListProps}
              isMobile
              onBack={handleMobileBack}
              onOpenAddDialog={handleMobileOpenAddDialog}
              activePlaylistTitle={activePlaylistTitle}
            />
          </LazyRegion>
        </Box>
      )}
    </Box>
  );

  // renders main app when token is available
  const renderMain = () => {
    if (isMobile) return renderMobileMain();
    return (
      <Grid container spacing={0}>
        <Grid xl={4} lg={4} md={6} sm={12} xs={12} sx={{ height: fullHeight }}>
          <LazyRegion label="The playlist list">
            <PlayList {...playListProps} />
          </LazyRegion>
        </Grid>
        <Grid xl={8} lg={8} md={6} sm={12} xs={12} sx={{ height: fullHeight }}>
          <LazyRegion label="The video list">
            <SubList {...subListProps} />
          </LazyRegion>
        </Grid>
      </Grid>
    );
  };

  // main app
  return (
    <ThemeProvider theme={appliedTheme}>
      <Box
        sx={{
          margin: 0,
          padding: 0,
          bgcolor: "background.default",
          height: "100%",
          position: "relative",
        }}
      >
        {/* nav bar */}
        <LazyRegion label="The navigation bar">
          <Box sx={{ position: "sticky", top: 0, left: 0, zIndex: 100 }}>
            <Navigation
              themeSwitcher={themeSwitcher}
              theme={theme}
              setPlayListUrl={handleNavSetPlayListUrl}
              unlistedMode={unlistedMode}
            />
            <Box sx={{ width: "100%", height: progressBarHeight + "px" }}>
              <LinearProgress
                sx={{ height: "100%", borderRadius: 0 }}
                variant={
                  isActuallyIndeterminate ? "indeterminate" : "determinate"
                }
                color="secondary"
                value={calculatedProgress}
              />
            </Box>
          </Box>
        </LazyRegion>
        {/* main grid */}
        <Paper sx={{ width: "100%", overflow: "hidden", position: "relative" }}>
          {token === null ? renderAuth() : renderMain()}
        </Paper>
        {/* snack bar */}
        <Stack spacing={2} sx={{ maxWidth: 600 }}>
          <Snackbar
            open={showSnackbar}
            autoHideDuration={6000}
            onClose={() => setSnackVisibility(false)}
            action={
              <IconButton
                size="small"
                aria-label="close"
                color="inherit"
                onClick={() => setSnackVisibility(false)}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            }
          >
            <Alert
              onClose={() => setSnackVisibility(false)}
              severity={snackSeverity}
              sx={{ width: "100%" }}
              action={
                snackAction ? (
                  <Button
                    color="inherit"
                    size="small"
                    onClick={() => {
                      setSnackVisibility(false);
                      snackAction.onClick();
                    }}
                  >
                    {snackAction.label}
                  </Button>
                ) : undefined
              }
            >
              {snackMsg}
            </Alert>
          </Snackbar>
        </Stack>
      </Box>
    </ThemeProvider>
  );
}
