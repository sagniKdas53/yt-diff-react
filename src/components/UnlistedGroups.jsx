import { Clear as ClearIcon } from "@mui/icons-material";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableSortLabel from "@mui/material/TableSortLabel";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import debounce from "lodash.debounce";
import PropTypes from "prop-types";
import { useCallback, useContext, useEffect, useMemo, useState } from "react";

import { NotificationContext } from "../contexts/NotificationContext";

import { useApiClient } from "../hooks/useApiClient.js";
import { useLatest } from "../hooks/useLatest.js";
import {
  UNLISTED_GROUPS,
  useUnlistedGroups,
} from "../hooks/useUnlistedGroups.js";
import { DEFAULT_PLAYLIST_PAGE_SIZE, UNLISTED } from "../router/routes.js";
import { PER_PAGE_LABEL, pageSizeOptions } from "../lib/pageSizes.js";
import TablePaginationActions from "./Pagination.jsx";

/** The row styling the playlists table uses, so both lists read alike. */
const ROW_SX = {
  transition: "box-shadow 0.2s",
  "&:hover": { boxShadow: "0 4px 10px rgba(0,0,0,0.1)" },
};

/** @type {(page: number, pageSize: number) => void} */
const NO_REPORT = () => {};

/**
 * The Watch cell's box in a playlist row, so a row here is as tall and as wide
 * as one there and the LIST buttons line up when UNLISTED is switched.
 */
const WATCH_BOX_SX = { m: 0, minWidth: 80, minHeight: 45 };

/**
 * One row, in the playlist rows' four columns: an empty ID slot, the name, a
 * Watch slot holding the count (or a channel's Watch select), and the LIST
 * button the playlist rows use, marked the same way when its list is open.
 *
 * @param {{label: string, count?: number, open: boolean, onLoad: () => void, children?: import("react").ReactNode}} props
 */
function GroupRow({ label, count, open, onLoad, children }) {
  return (
    <TableRow hover selected={open} tabIndex={-1} sx={ROW_SX}>
      <TableCell align="left" style={{ paddingInlineEnd: "0px" }} />
      <TableCell
        align="left"
        sx={{ width: "75%" }}
        style={{
          paddingInline: "0px",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {label}
      </TableCell>
      <TableCell
        align="right"
        style={{ paddingInlineEnd: "0px", paddingTop: "0px" }}
      >
        {children ?? (
          <Box
            sx={{
              ...WATCH_BOX_SX,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
              pb: "4px",
              boxSizing: "border-box",
            }}
          >
            <Typography
              variant="body2"
              component="span"
              data-testid="group-count"
            >
              {count ?? ""}
            </Typography>
          </Box>
        )}
      </TableCell>
      <TableCell align="center" style={{ paddingInline: "8px" }}>
        <Button
          size="small"
          variant="contained"
          color={open ? "success" : "secondary"}
          aria-pressed={open}
          aria-label={`List ${label}`}
          onClick={onLoad}
        >
          <Typography variant="button">{open ? "OPEN" : "LIST"}</Typography>
        </Button>
      </TableCell>
    </TableRow>
  );
}

GroupRow.propTypes = {
  label: PropTypes.string.isRequired,
  count: PropTypes.number,
  open: PropTypes.bool.isRequired,
  onLoad: PropTypes.func.isRequired,
  children: PropTypes.node,
};

/** The modes the playlist rows offer, less N/A, which is where a channel starts. */
const WATCH_MODES = Object.freeze(["Start", "End", "Full"]);

const NO_URL_REASON =
  "No channel URL is stored for this channel, so it can't be watched.";

/**
 * The Watch select on a channel the filing job made. The job never indexes
 * one, so it sits at N/A until a mode is chosen here, and choosing asks first,
 * since the whole channel is then indexed.
 */
function ChannelWatch({ channel, onChoose }) {
  const disabled = !channel.channelUrl;
  const labelId = `watch-${channel.playlistUrl}-label`;
  const select = (
    <FormControl variant="standard" sx={WATCH_BOX_SX} size="small">
      <InputLabel id={labelId}>
        <span data-testid="group-count">{channel.videoCount ?? ""}</span>
        {" videos"}
      </InputLabel>
      <Select
        labelId={labelId}
        value="N/A"
        disabled={disabled}
        inputProps={{ "aria-label": `Watch ${channel.title}` }}
        onChange={(event) => {
          if (event.target.value !== "N/A")
            onChoose(channel, event.target.value);
        }}
      >
        <MenuItem value="N/A">N/A</MenuItem>
        {WATCH_MODES.map((mode) => (
          <MenuItem key={mode} value={mode}>
            {mode}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
  if (!disabled) return select;
  // A disabled control fires no events, so the reason hangs off a wrapper.
  return (
    <Tooltip title={NO_URL_REASON}>
      <span data-testid="watch-disabled-reason" aria-label={NO_URL_REASON}>
        {select}
      </span>
    </Tooltip>
  );
}

ChannelWatch.propTypes = {
  channel: PropTypes.shape({
    playlistUrl: PropTypes.string,
    videoCount: PropTypes.number,
    title: PropTypes.string,
    channelUrl: PropTypes.string,
  }).isRequired,
  onChoose: PropTypes.func.isRequired,
};

/**
 * The left panel in Unlisted mode: the six groups, then the channels the
 * filing job made, paged and filtered like the playlists list.
 */
export default function UnlistedGroups({
  playListUrl,
  view,
  saved,
  reFetch,
  tableContainerHeight,
  onOpenGroup,
  onOpenChannel,
  initialPage = 0,
  initialRowsPerPage = DEFAULT_PLAYLIST_PAGE_SIZE,
  onPaginationChange = NO_REPORT,
}) {
  const api = useApiClient();
  const { setSnack } = useContext(NotificationContext);
  const [pendingWatch, setPendingWatch] = useState(
    /** @type {?{playlistUrl: string, title: string, mode: import("../api/generated/apiTypes.js").ChannelsMonitorRequest["monitoringType"]}} */ (
      null
    ),
  );
  const [submitting, setSubmitting] = useState(false);
  const [page, setPage] = useState(initialPage);
  const [rowsPerPage, setRowsPerPage] = useState(initialRowsPerPage);
  // The page is the route's, read again whenever the route changes it: Back
  // and Forward restore a page without remounting this list. Paging here
  // reports to the route, so the route then agrees and nothing changes.
  const [routePage, setRoutePage] = useState([initialPage, initialRowsPerPage]);
  if (routePage[0] !== initialPage || routePage[1] !== initialRowsPerPage) {
    setRoutePage([initialPage, initialRowsPerPage]);
    setPage(initialPage);
    setRowsPerPage(initialRowsPerPage);
  }
  const [localQuery, setLocalQuery] = useState("");
  const [query, setQuery] = useState("");

  const start = page * rowsPerPage;
  const { summary, channels, channelCount, removeChannel } = useUnlistedGroups({
    api,
    reFetch,
    start,
    stop: start + rowsPerPage,
    query,
  });

  /**
   * A new search starts on the first page, and the route is told so: left on
   * the old page, a reload or Back would land somewhere the search never was.
   * Read through a box because the debounced call below is made once.
   */
  const toFirstPage = useLatest(() => {
    setPage(0);
    if (page !== 0) onPaginationChange(0, rowsPerPage);
  });

  const debouncedQuery = useMemo(
    () =>
      debounce((value) => {
        setQuery(value.trim());
        toFirstPage.current();
      }, 500),
    [toFirstPage],
  );
  useEffect(() => () => debouncedQuery.cancel(), [debouncedQuery]);

  const handleQueryChange = (event) => {
    setLocalQuery(event.target.value);
    debouncedQuery(event.target.value);
  };
  const clearQuery = () => {
    debouncedQuery.cancel();
    setLocalQuery("");
    setQuery("");
    toFirstPage.current();
  };

  const handleChangePage = useCallback(
    (_event, newPage) => {
      const next = Math.max(0, newPage);
      setPage(next);
      onPaginationChange(next, rowsPerPage);
    },
    [rowsPerPage, onPaginationChange],
  );

  const handleChangeRowsPerPage = (event) => {
    const size = +event.target.value;
    setRowsPerPage(size);
    setPage(0);
    onPaginationChange(0, size);
  };

  const chooseWatch = (channel, mode) =>
    setPendingWatch({
      playlistUrl: channel.playlistUrl,
      title: channel.title,
      mode,
    });

  /** Posts the mode once; the channel is then a real playlist, not listed here. */
  const confirmWatch = async () => {
    if (!pendingWatch || submitting) return;
    const { playlistUrl, title, mode } = pendingWatch;
    setSubmitting(true);
    try {
      await api.post("/channels/monitor", {
        playlistUrl,
        monitoringType: mode,
      });
      removeChannel(playlistUrl);
      setSnack(`Watching ${title}. It is being indexed now.`, "success");
    } catch (error) {
      if (!error.sessionExpired) {
        setSnack(`Couldn't watch ${title}: ${error.message}`, "error");
      }
    } finally {
      setSubmitting(false);
      setPendingWatch(null);
    }
  };

  const groupIsOpen = (group) =>
    playListUrl === UNLISTED &&
    (view ?? null) === group.view &&
    (saved ?? null) === group.saved;

  const countOf = (group) => {
    const value = summary ? Reflect.get(summary, group.count) : undefined;
    return typeof value === "number" ? value : undefined;
  };

  return (
    <Box sx={{ width: "100%", overflow: "hidden", position: "relative" }}>
      <TableContainer sx={{ height: tableContainerHeight, overflowX: "auto" }}>
        <Table stickyHeader size="small" aria-label="Unlisted groups">
          <TableHead>
            <TableRow>
              {/* The playlists table's four header cells, so the columns
                  stay put when UNLISTED is switched. The ID label is kept,
                  hidden, only to hold that column at the same width. */}
              <TableCell align="justify" style={{ paddingInlineEnd: "0px" }}>
                <TableSortLabel
                  aria-hidden="true"
                  tabIndex={-1}
                  sx={{ visibility: "hidden" }}
                >
                  ID
                </TableSortLabel>
              </TableCell>
              <TableCell
                align="left"
                sx={{ width: { xs: "50%", sm: "60%", md: "75%" } }}
                style={{ paddingInline: "0px" }}
              >
                <TextField
                  id="unlisted-search-input"
                  label="Group or channel"
                  variant="outlined"
                  size="small"
                  value={localQuery}
                  onChange={handleQueryChange}
                  sx={{ width: "100%", minWidth: "150px" }}
                  InputProps={{
                    endAdornment: localQuery ? (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          onClick={clearQuery}
                          edge="end"
                          aria-label="Clear the filter"
                        >
                          <ClearIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : null,
                  }}
                />
              </TableCell>
              <TableCell align="center" style={{ paddingInlineEnd: "0px" }}>
                Videos
              </TableCell>
              <TableCell
                align="center"
                style={{ paddingInline: "8px", paddingTop: "4px" }}
              >
                Load
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {UNLISTED_GROUPS.map((group) => (
              <GroupRow
                key={group.key}
                label={group.label}
                count={countOf(group)}
                open={groupIsOpen(group)}
                onLoad={() =>
                  onOpenGroup({
                    view: group.view,
                    saved: group.saved,
                    title: group.label,
                  })
                }
              />
            ))}
            {channels.map((channel) => (
              <GroupRow
                key={channel.playlistUrl}
                label={channel.title}
                open={playListUrl === channel.playlistUrl}
                onLoad={() => onOpenChannel(channel.playlistUrl, channel.title)}
              >
                <ChannelWatch channel={channel} onChoose={chooseWatch} />
              </GroupRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination
        rowsPerPageOptions={pageSizeOptions([10, 25, 50], rowsPerPage)}
        component="div"
        labelRowsPerPage={PER_PAGE_LABEL}
        count={channelCount}
        rowsPerPage={rowsPerPage}
        page={channelCount > 0 ? page : 0}
        onPageChange={handleChangePage}
        onRowsPerPageChange={handleChangeRowsPerPage}
        ActionsComponent={TablePaginationActions}
      />
      <Dialog
        open={pendingWatch !== null}
        onClose={() => !submitting && setPendingWatch(null)}
        aria-labelledby="watch-channel-title"
      >
        <DialogTitle id="watch-channel-title">
          {pendingWatch ? `Watch ${pendingWatch.title}?` : ""}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {pendingWatch
              ? `The whole channel will be indexed, not only the videos you have collected from it, and then watched with ${pendingWatch.mode}. It moves to your playlists.`
              : ""}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingWatch(null)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={() => void confirmWatch()}
            disabled={submitting}
          >
            Watch
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

UnlistedGroups.propTypes = {
  playListUrl: PropTypes.string,
  view: PropTypes.string,
  saved: PropTypes.bool,
  reFetch: PropTypes.string.isRequired,
  tableContainerHeight: PropTypes.string.isRequired,
  onOpenGroup: PropTypes.func.isRequired,
  onOpenChannel: PropTypes.func.isRequired,
  initialPage: PropTypes.number,
  initialRowsPerPage: PropTypes.number,
  onPaginationChange: PropTypes.func,
};
