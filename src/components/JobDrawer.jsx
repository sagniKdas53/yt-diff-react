import PropTypes from "prop-types";
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Divider from "@mui/material/Divider";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import LinearProgress from "@mui/material/LinearProgress";
import Typography from "@mui/material/Typography";
import {
  ArrowDownward as MoveDownIcon,
  ArrowUpward as MoveUpIcon,
  Close as CancelIcon,
  Download as DownloadIcon,
  Pause as PauseIcon,
  PlayArrow as PlayIcon,
  PlaylistPlay as ListingIcon,
} from "@mui/icons-material";
import { useJobQueue } from "../hooks/useJobQueue.js";
import { NotificationContext } from "../contexts/NotificationContext.jsx";

/**
 * @typedef {"default"|"primary"|"secondary"|"error"|"info"|"success"|"warning"} BadgeColor
 */

/**
 * Bytes in the units a person reads, not the units the network counts in.
 *
 * Decimal rather than binary, because that is how every file size a person
 * has ever been shown was labelled — a "700 MB" video is 700 MB here too.
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** Seconds as "about four minutes", or "" when there is nothing to say. */
function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  if (seconds < 60) return `${Math.ceil(seconds)}s left`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m left`;
  return `${Math.round(minutes / 60)}h left`;
}

/**
 * The running order of a queue: what is happening, then what is waiting, then
 * what was stopped. Paused sits last because nothing is happening to it.
 */
const STATE_ORDER = { running: 0, queued: 1, paused: 2 };

/**
 * The order given to a state this build does not know about. An unknown state
 * gets no claim to be happening or waiting, so it sorts after every known one —
 * past the last entry in STATE_ORDER, whose value is read rather than repeated
 * here so that adding a state cannot quietly make this tie with it.
 */
const UNKNOWN_STATE_ORDER = Math.max(...Object.values(STATE_ORDER)) + 1;

function byActivity(a, b) {
  const byState =
    (STATE_ORDER[a.state] ?? UNKNOWN_STATE_ORDER) -
    (STATE_ORDER[b.state] ?? UNKNOWN_STATE_ORDER);
  // A job the server sent without a position is as close to the front as a
  // position of 0, so a missing number never becomes a NaN comparison.
  return byState !== 0
    ? byState
    : (a.queuePosition ?? 0) - (b.queuePosition ?? 0);
}

/**
 * What the toolbar button says: `2 downloading · 5 queued`, with the parts
 * that are zero left out, or "" when nothing is happening.
 *
 * @param {Array<{state: string}>} downloads
 * @param {Array<{state: string}>} listings
 */
function queueSummary(downloads, listings) {
  const count = (jobs, state) => jobs.filter((j) => j.state === state).length;
  const parts = [
    [count(downloads, "running"), "downloading"],
    [count(downloads, "queued"), "queued"],
    [count(downloads, "paused"), "paused"],
    [listings.length, "indexing"],
  ]
    .filter(([n]) => n > 0)
    .map(([n, label]) => `${n} ${label}`);
  return parts.join(" · ");
}

/**
 * A queued job on one line: its place, its title, and the buttons. A queue
 * can run to dozens of jobs, and two lines each made it a scroll.
 *
 * Only downloads move: listings wait in their own plain line, first come
 * first served. Pause on a queued download holds it in place.
 */
function QueuedRow({ job, kind, onAct, busy, first, last }) {
  const name = job.title || job.url;
  const resumed = kind === "download" && job.progress?.downloadedBytes > 0;
  const partial = resumed
    ? ` · ${formatBytes(job.progress.downloadedBytes)} kept`
    : "";
  return (
    <Box
      data-job={job.id}
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 0.5,
        pl: 2,
        pr: 1,
        py: 0.25,
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ minWidth: "3ch" }}
        aria-label={job.queuePosition > 0 ? `position ${job.queuePosition}` : undefined}
      >
        {job.queuePosition > 0 ? job.queuePosition : ""}
      </Typography>
      <Typography
        variant="body2"
        noWrap
        title={`${name}${partial}`}
        sx={{ flex: 1, minWidth: 0 }}
      >
        {name}
        {partial && (
          <Typography component="span" variant="caption" color="text.secondary">
            {partial}
          </Typography>
        )}
      </Typography>
      {kind === "download" && (
        <>
          <IconButton
            size="small"
            aria-label={`Move ${name} up`}
            disabled={busy || first}
            onClick={() => onAct(job.id, "move-up")}
          >
            <MoveUpIcon fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            aria-label={`Move ${name} down`}
            disabled={busy || last}
            onClick={() => onAct(job.id, "move-down")}
          >
            <MoveDownIcon fontSize="small" />
          </IconButton>
          <IconButton
            size="small"
            aria-label={`Hold ${name}`}
            disabled={busy}
            onClick={() => onAct(job.id, "pause")}
          >
            <PauseIcon fontSize="small" />
          </IconButton>
        </>
      )}
      <IconButton
        size="small"
        color="error"
        aria-label={`Cancel ${name}`}
        disabled={busy}
        onClick={() => onAct(job.id, "cancel")}
      >
        <CancelIcon fontSize="small" />
      </IconButton>
    </Box>
  );
}

QueuedRow.propTypes = {
  job: PropTypes.shape({
    id: PropTypes.string.isRequired,
    url: PropTypes.string.isRequired,
    title: PropTypes.string,
    queuePosition: PropTypes.number,
    progress: PropTypes.object,
  }).isRequired,
  kind: PropTypes.string.isRequired,
  onAct: PropTypes.func.isRequired,
  busy: PropTypes.bool,
  first: PropTypes.bool,
  last: PropTypes.bool,
};

const MemoQueuedRow = memo(QueuedRow);

/**
 * One job, its progress, and the actions its state allows.
 *
 * The controls are derived from `state` rather than from flags the server
 * sends alongside it — a `pausable` field is one more thing that can disagree
 * with the state it describes, and this is the only place that would notice.
 */
function JobRow({ job, kind, onAct, busy }) {
  const running = job.state === "running";
  const paused = job.state === "paused";
  const queued = job.state === "queued";

  let detail = "";
  if (queued) {
    const pos = job.queuePosition > 0 ? `position ${job.queuePosition}` : "";
    if (kind === "download" && job.progress?.downloadedBytes > 0) {
      const bytes = job.progress.totalBytes
        ? `${formatBytes(job.progress.downloadedBytes)} of ${formatBytes(job.progress.totalBytes)}`
        : formatBytes(job.progress.downloadedBytes);
      detail = pos
        ? `Queued · ${pos} · resumed from ${bytes}`
        : `Queued · resumed from ${bytes}`;
    } else {
      detail = pos ? `Queued · ${pos}` : "Queued";
    }
  } else if (paused && job.held) {
    // Held before it started: it keeps its place and has nothing on disk.
    detail =
      job.queuePosition > 0
        ? `Held · position ${job.queuePosition}`
        : "Held";
  } else if (paused) {
    detail = kind === "download"
      ? "Paused · partial file kept"
      : "Paused · partial index kept";
  } else if (kind === "listing") {
    detail = job.itemsIndexed
      ? `Running · ${job.itemsIndexed} items indexed`
      : "Running";
  } else if (job.progress) {
    const { downloadedBytes, totalBytes, bytesPerSecond, etaSeconds } =
      job.progress;
    const bits = [];
    if (Number.isFinite(downloadedBytes)) {
      bits.push(
        totalBytes
          ? `${formatBytes(downloadedBytes)} of ${formatBytes(totalBytes)}`
          : formatBytes(downloadedBytes),
      );
    }
    if (Number.isFinite(bytesPerSecond) && bytesPerSecond > 0) {
      bits.push(`${formatBytes(bytesPerSecond)}/s`);
    }
    const eta = formatEta(etaSeconds);
    if (eta) bits.push(eta);
    detail = bits.length ? `Running · ${bits.join(" · ")}` : "Running";
  } else {
    detail = "Running";
  }

  // A download with a known total can be shown exactly; one without cannot,
  // and an indeterminate bar is the honest answer rather than a fake fraction.
  const known = job.progress && job.progress.totalBytes > 0;
  const percent = known
    ? Math.min(100, (job.progress.downloadedBytes / job.progress.totalBytes) * 100)
    : null;

  return (
    // A plain column rather than a ListItem: ListItem's `secondaryAction` is
    // absolutely positioned against the text, which put the buttons straight
    // over the progress line. Nothing here is a list item semantically either
    // — it is a row of controls that has to lay out top to bottom.
    <Box
      // Stable hook for the row, so a test can scope to one job's controls
      // rather than to whatever happens to wrap them.
      data-job={job.id}
      sx={{ px: 2, py: 1.25, borderBottom: 1, borderColor: "divider" }}
    >
      <Typography variant="body2" noWrap title={job.title || job.url}>
        {job.title || job.url}
      </Typography>
      <Typography variant="caption" color="text.secondary" component="div">
        {detail}
      </Typography>
      {/* A listing runs for minutes with no number to show, so it is
          indeterminate by nature; a download has real bytes and says so. A
          queued or paused job shows no bar at all — there is nothing in
          flight to be a fraction of. */}
      {running &&
        (kind === "listing" || percent === null ? (
          <LinearProgress
            aria-label={`${job.title || job.url} progress`}
            sx={{ mt: 1 }}
          />
        ) : (
          <LinearProgress
            aria-label={`${job.title || job.url} progress`}
            variant="determinate"
            value={percent}
            sx={{ mt: 1 }}
          />
        ))}
      {paused && !job.held && (
        <Chip
          size="small"
          label={kind === "download" ? "Kept on disk" : "Kept in index"}
          sx={{ mt: 1, alignSelf: "flex-start" }}
        />
      )}
      {queued && (
        <Typography variant="caption" component="div" sx={{ mt: 0.5 }}>
          {kind === "download" && job.progress?.downloadedBytes > 0
            ? "Resuming with partial download retained."
            : "Nothing downloaded yet — cancelling this one costs nothing."}
        </Typography>
      )}
      <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
        {running && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<PauseIcon fontSize="small" />}
            disabled={busy}
            onClick={() => onAct(job.id, "pause")}
          >
            Pause
          </Button>
        )}
        {paused && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<PlayIcon fontSize="small" />}
            disabled={busy}
            onClick={() => onAct(job.id, "resume")}
          >
            Resume
          </Button>
        )}
        <Button
          size="small"
          color="error"
          disabled={busy}
          onClick={() => onAct(job.id, "cancel")}
        >
          Cancel
        </Button>
      </Box>
    </Box>
  );
}

JobRow.propTypes = {
  job: PropTypes.shape({
    id: PropTypes.string.isRequired,
    url: PropTypes.string.isRequired,
    title: PropTypes.string,
    state: PropTypes.string.isRequired,
    queuePosition: PropTypes.number,
    progress: PropTypes.object,
    itemsIndexed: PropTypes.number,
    held: PropTypes.bool,
  }).isRequired,
  kind: PropTypes.string.isRequired,
  onAct: PropTypes.func.isRequired,
  busy: PropTypes.bool,
};

const MemoJobRow = memo(JobRow);

/** A titled group of jobs, or nothing at all when the group is empty. */
function JobGroup({ heading, Icon, jobs, kind, onAct, busyId }) {
  if (jobs.length === 0) return null;
  // The ends of the line are what can't move further, whatever is running
  // or paused around them.
  const queued = jobs.filter((job) => job.state === "queued");
  const firstQueued = queued.at(0)?.id;
  const lastQueued = queued.at(-1)?.id;
  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, px: 2, pt: 2 }}>
        <Icon fontSize="small" />
        <Typography variant="subtitle2" color="text.secondary">
          {heading}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {jobs.length}
        </Typography>
      </Box>
      <Box>
        {jobs.map((job) =>
          job.state === "queued" ? (
            <MemoQueuedRow
              key={job.id}
              job={job}
              kind={kind}
              onAct={onAct}
              busy={busyId === job.id}
              first={job.id === firstQueued}
              last={job.id === lastQueued}
            />
          ) : (
            <MemoJobRow
              key={job.id}
              job={job}
              kind={kind}
              onAct={onAct}
              busy={busyId === job.id}
            />
          ),
        )}
      </Box>
    </Box>
  );
}

JobGroup.propTypes = {
  heading: PropTypes.string.isRequired,
  Icon: PropTypes.elementType.isRequired,
  jobs: PropTypes.array.isRequired,
  kind: PropTypes.string.isRequired,
  onAct: PropTypes.func.isRequired,
  busyId: PropTypes.string,
};

const MemoJobGroup = memo(JobGroup);

/**
 * Every download and playlist listing the server is running or holding, and
 * the three things that can be done to each one.
 *
 * The toolbar button sits beside the notification manager's because the two
 * answer the same question — what is the server doing for me right now — and a
 * user watching a long index should not have to hunt for either.
 *
 * @param {{enabled: boolean, badgeColor: BadgeColor}} props
 *   `enabled` is whether there is a session to poll with; without one there is
 *   no queue to read, so the button is not rendered at all.
 */
/**
 * A visually hidden polite status region, for what the drawer says aloud.
 */
function StatusRegion({ children }) {
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        position: "absolute",
        width: 1,
        height: 1,
        overflow: "hidden",
        clip: "rect(0 0 0 0)",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </Box>
  );
}

StatusRegion.propTypes = {
  children: PropTypes.node,
};

export default function JobDrawer({ enabled, badgeColor }) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const { setSnack } = useContext(NotificationContext);
  const { jobs, error, act } = useJobQueue({ enabled, open });

  const downloads = useMemo(
    () => [...jobs.downloads].sort(byActivity),
    [jobs.downloads],
  );
  const listings = useMemo(
    () => [...jobs.listings].sort(byActivity),
    [jobs.listings],
  );
  const active = downloads.length + listings.length;
  const summary = queueSummary(downloads, listings);
  const canPauseAll = downloads.some(
    (job) => job.state === "running" || job.state === "queued",
  );
  const canResumeAll = downloads.some((job) => job.state === "paused");

  // A download that was running and is gone from the next read has
  // finished, unless it went because someone here cancelled it. The drawer
  // is often closed, so this is said in a status region rather than shown.
  const [announcement, setAnnouncement] = useState("");
  const cancelledRef = useRef(new Set());
  const lastRunningRef = useRef(new Map());
  useEffect(() => {
    const present = new Set(jobs.downloads.map((job) => job.id));
    const finished = [...lastRunningRef.current]
      .filter(([id]) => !present.has(id) && !cancelledRef.current.has(id))
      .map(([, name]) => name);
    lastRunningRef.current = new Map(
      jobs.downloads
        .filter((job) => job.state === "running")
        .map((job) => [job.id, job.title || job.url]),
    );
    if (finished.length > 0) {
      setAnnouncement(
        finished.length === 1
          ? `${finished[0]} finished downloading`
          : `${finished.length} downloads finished`,
      );
    }
  }, [jobs.downloads]);

  const onAct = useCallback(
    async (id, action) => {
      setBusyId(id ?? "*");
      if (action === "cancel" && id) cancelledRef.current.add(id);
      try {
        await act(id, action);
      } catch (failure) {
        // A refused action and a dropped connection are both just a button
        // that visibly did nothing, and the user pressed it. `api.post`
        // throws an `ApiError` carrying the server's own message for a
        // refusal, and something bare for anything that never reached the
        // server — hence the fallback rather than a bare `failure.message`.
        // A dead session is already reported by the transport itself.
        if (failure?.sessionExpired) return;
        const reason =
          failure?.message ??
          (Number.isFinite(failure?.status)
            ? `Request failed (${failure.status})`
            : "the server did not answer");
        setSnack(
          `Failed to ${action.replace("-", " ")}${id ? ` ${id}` : ""}: ${reason}`,
          "error",
        );
      } finally {
        setBusyId(null);
      }
    },
    [act, setSnack],
  );

  if (!enabled) return null;

  return (
    <>
      <StatusRegion>{announcement}</StatusRegion>
      <Button
        onClick={() => setOpen(true)}
        color="inherit"
        sx={{ minWidth: "auto", p: { xs: 0.5, sm: 1 } }}
        aria-label={summary ? `Downloads: ${summary}` : "Downloads"}
      >
        <Badge
          color={badgeColor}
          badgeContent={active}
          variant={active > 0 ? "standard" : "dot"}
          anchorOrigin={{ vertical: "top", horizontal: "right" }}
        >
          <DownloadIcon />
        </Badge>
        <Typography
          variant="button"
          display={{ xs: "none", sm: "none", md: "block" }}
          // Clear of the badge, which sits over the icon's corner.
          sx={{ ml: active > 0 ? 1.5 : 0.5 }}
        >
          {summary || "Downloads"}
        </Typography>
      </Button>
      <Drawer anchor="right" open={open} onClose={() => setOpen(false)}>
        {/* The open drawer is modal: it hides the page, and the region above
            with it, from screen readers. This one is inside, so a download
            that finishes while the queue is open is still said. */}
        <StatusRegion>{announcement}</StatusRegion>
        <Box
          sx={{
            width: 360,
            display: "flex",
            flexDirection: "column",
            height: "100%",
          }}
        >
          <Box
            sx={{
              p: 2,
              position: "sticky",
              top: 0,
              bgcolor: "background.paper",
              zIndex: 1,
              borderBottom: 1,
              borderColor: "divider",
            }}
          >
            <Typography variant="h6" gutterBottom sx={{ m: 0 }}>
              Downloads
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {summary || "Nothing running or queued"}
            </Typography>
            <Box sx={{ display: "flex", gap: 1, mt: 1 }}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<PauseIcon fontSize="small" />}
                disabled={!canPauseAll || busyId === "*"}
                onClick={() => onAct(null, "pause-all")}
              >
                Pause all
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<PlayIcon fontSize="small" />}
                disabled={!canResumeAll || busyId === "*"}
                onClick={() => onAct(null, "resume-all")}
              >
                Resume all
              </Button>
            </Box>
          </Box>
          {error && (
            <Box sx={{ px: 2, pt: 1 }}>
              <Typography variant="caption" color="error">
                {error}
              </Typography>
            </Box>
          )}
          <Box sx={{ flexGrow: 1, overflowY: "auto", pb: 2 }}>
            <MemoJobGroup
              heading="Listings"
              Icon={ListingIcon}
              jobs={listings}
              kind="listing"
              onAct={onAct}
              busyId={busyId}
            />
            {listings.length > 0 && downloads.length > 0 && (
              <Divider sx={{ mt: 2 }} />
            )}
            <MemoJobGroup
              heading="Videos"
              Icon={DownloadIcon}
              jobs={downloads}
              kind="download"
              onAct={onAct}
              busyId={busyId}
            />
            {active === 0 && !error && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ px: 2, pt: 3 }}
              >
                Nothing running or queued.
              </Typography>
            )}
          </Box>
        </Box>
      </Drawer>
    </>
  );
}

JobDrawer.propTypes = {
  enabled: PropTypes.bool,
  badgeColor: PropTypes.oneOf([
    "default",
    "primary",
    "secondary",
    "error",
    "info",
    "success",
    "warning",
  ]),
};