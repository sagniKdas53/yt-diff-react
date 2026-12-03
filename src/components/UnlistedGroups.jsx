import { Clear as ClearIcon } from "@mui/icons-material";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableContainer from "@mui/material/TableContainer";
import TableHead from "@mui/material/TableHead";
import TablePagination from "@mui/material/TablePagination";
import TableRow from "@mui/material/TableRow";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import debounce from "lodash.debounce";
import PropTypes from "prop-types";
import { useCallback, useEffect, useMemo, useState } from "react";

import { useApiClient } from "../hooks/useApiClient.js";
import {
  UNLISTED_GROUPS,
  useUnlistedGroups,
} from "../hooks/useUnlistedGroups.js";
import { DEFAULT_PLAYLIST_PAGE_SIZE, UNLISTED } from "../router/routes.js";
import TablePaginationActions from "./Pagination.jsx";

/** The row styling the playlists table uses, so both lists read alike. */
const ROW_SX = {
  transition: "box-shadow 0.2s",
  "&:hover": { boxShadow: "0 4px 10px rgba(0,0,0,0.1)" },
};

/** @type {(page: number, pageSize: number) => void} */
const NO_REPORT = () => {};

/**
 * One row: a name, its count, and the LIST button the playlist rows use,
 * marked the same way when its list is the one open.
 */
function GroupRow({ label, count, open, onLoad, children }) {
  return (
    <TableRow hover tabIndex={-1} sx={ROW_SX}>
      <TableCell
        align="left"
        sx={{ width: "75%" }}
        style={{ overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {label}
      </TableCell>
      <TableCell align="right" style={{ paddingInlineEnd: "0px" }}>
        <Typography variant="body2" component="span" data-testid="group-count">
          {count ?? ""}
        </Typography>
      </TableCell>
      <TableCell align="right" style={{ paddingInlineEnd: "0px" }}>
        {children}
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
          <Typography variant="button">{open ? "DONE" : "LIST"}</Typography>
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
  isMobile = false,
}) {
  const api = useApiClient();
  const [page, setPage] = useState(initialPage);
  const [rowsPerPage, setRowsPerPage] = useState(initialRowsPerPage);
  const [localQuery, setLocalQuery] = useState("");
  const [query, setQuery] = useState("");

  const start = page * rowsPerPage;
  const { summary, channels, channelCount } = useUnlistedGroups({
    api,
    reFetch,
    start,
    stop: start + rowsPerPage,
    query,
  });

  const debouncedQuery = useMemo(
    () =>
      debounce((value) => {
        setQuery(value.trim());
        setPage(0);
      }, 500),
    [],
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
    setPage(0);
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
              <TableCell colSpan={4} style={{ paddingInline: "8px" }}>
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
                count={channel.videoCount}
                open={playListUrl === channel.playlistUrl}
                onLoad={() => onOpenChannel(channel.playlistUrl, channel.title)}
              />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <TablePagination
        rowsPerPageOptions={[10, 25, 50]}
        component="div"
        labelRowsPerPage={isMobile ? "IC:" : "Item count:"}
        count={channelCount}
        rowsPerPage={rowsPerPage}
        page={channelCount > 0 ? page : 0}
        onPageChange={handleChangePage}
        onRowsPerPageChange={handleChangeRowsPerPage}
        ActionsComponent={TablePaginationActions}
      />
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
  isMobile: PropTypes.bool,
};
