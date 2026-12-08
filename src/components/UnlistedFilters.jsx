import {
  ArrowDropDown as ArrowDropDownIcon,
  Check as CheckIcon,
} from "@mui/icons-material";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import ListSubheader from "@mui/material/ListSubheader";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Popover from "@mui/material/Popover";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import useMediaQuery from "@mui/material/useMediaQuery";
import debounce from "lodash.debounce";
import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";

import { useApiClient } from "../hooks/useApiClient.js";
import { NO_FILTER } from "../router/routes.js";

/** How the length bands read. The bounds are the backend's. */
const LENGTH_LABELS = Object.freeze({
  clip: "Clip",
  short: "Short",
  medium: "Medium",
  long: "Long",
  unknown: "Unknown",
});

const MONTHS = Object.freeze([
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]);

/** @type {import("../api/generated/apiTypes.js").LibraryFacetsResponse} */
const NO_FACETS = Object.freeze({
  saved: { saved: 0, links: 0 },
  sites: [],
  years: [],
  months: [],
  lengths: [],
  creators: [],
});

/**
 * The options each filter offers, counted under the open group and the other
 * filters, from `/library/facets`. `creatorQuery` narrows the creator list as
 * you type, since a pile can hold thousands of creators.
 */
function useFacets({ view, saved, filter, creatorQuery, reFetch }) {
  const api = useApiClient();
  const [facets, setFacets] = useState(NO_FACETS);
  // `reFetch` is the video list's token: a video added or deleted changes the
  // counts the menus show, so they are fetched again with the list.
  const key = JSON.stringify({ view, saved, filter, creatorQuery, reFetch });

  useEffect(() => {
    let active = true;
    const parsed = JSON.parse(key);
    const narrowed = { ...parsed.filter };
    if (parsed.saved !== null) narrowed.saved = parsed.saved;
    api
      .post("/library/facets", {
        ...(parsed.view ? { view: parsed.view } : {}),
        ...(Object.keys(narrowed).length > 0 ? { filter: narrowed } : {}),
        ...(parsed.creatorQuery ? { creatorQuery: parsed.creatorQuery } : {}),
      })
      .then((json) => {
        if (active) setFacets(json);
      })
      .catch(() => {
        // The menus stay empty; the list itself is unaffected.
        if (active) setFacets(NO_FACETS);
      });
    return () => {
      active = false;
    };
  }, [api, key]);

  return facets;
}

/** A filter's button: its name, or its value once one is chosen. */
function FilterButton({ label, value, onClick, fullWidth = false }) {
  return (
    <Button
      size="small"
      variant={value ? "contained" : "outlined"}
      color={value ? "secondary" : "inherit"}
      endIcon={<ArrowDropDownIcon />}
      onClick={onClick}
      fullWidth={fullWidth}
      aria-label={value ? `${label}: ${value}` : label}
      sx={{ whiteSpace: "nowrap", textTransform: "none", minWidth: 0 }}
    >
      {value || label}
    </Button>
  );
}

FilterButton.propTypes = {
  label: PropTypes.string.isRequired,
  value: PropTypes.string,
  onClick: PropTypes.func.isRequired,
  fullWidth: PropTypes.bool,
};

/** One menu entry, ticked when it is the value in force. */
function Choice({ selected, onClick, children, count }) {
  return (
    <MenuItem selected={selected} onClick={onClick}>
      <ListItemIcon>
        {selected ? <CheckIcon fontSize="small" /> : null}
      </ListItemIcon>
      <ListItemText>{children}</ListItemText>
      {count !== undefined && (
        <Box component="span" sx={{ ml: 2, color: "text.secondary" }}>
          {count}
        </Box>
      )}
    </MenuItem>
  );
}

Choice.propTypes = {
  selected: PropTypes.bool,
  onClick: PropTypes.func.isRequired,
  children: PropTypes.node,
  count: PropTypes.number,
};

/**
 * Site, Added, Length and Creator for the open Unlisted group, in the header
 * row beside the Title box. Under 900 px they fold into one Filters button so
 * the row keeps its height.
 */
export default function UnlistedFilters({
  view = null,
  saved = null,
  filter = NO_FILTER,
  onChange,
  reFetch = "",
}) {
  const narrow = useMediaQuery("(max-width:899.95px)");
  const [menu, setMenu] = useState(
    /** @type {?{name: string, anchor: HTMLElement}} */ (null),
  );
  const [foldAnchor, setFoldAnchor] = useState(
    /** @type {?HTMLElement} */ (null),
  );
  const [creatorInput, setCreatorInput] = useState("");
  const [creatorQuery, setCreatorQuery] = useState("");

  const facets = useFacets({ view, saved, filter, creatorQuery, reFetch });

  const debouncedCreator = useMemo(
    () => debounce((value) => setCreatorQuery(value.trim()), 300),
    [],
  );
  useEffect(() => () => debouncedCreator.cancel(), [debouncedCreator]);

  const open = (name) => (event) =>
    setMenu({ name, anchor: event.currentTarget });
  const close = () => setMenu(null);

  /** Sets or clears one filter. A month goes with its year. */
  const set = (patch) => {
    const next = { ...filter, ...patch };
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === null || value === "") {
        Reflect.deleteProperty(next, key);
      }
    }
    if (!next.year) Reflect.deleteProperty(next, "month");
    onChange(Object.keys(next).length > 0 ? next : NO_FILTER);
  };
  const choose = (patch) => {
    set(patch);
    close();
  };

  const siteName =
    filter.site &&
    (facets.sites.find((s) => s.site === filter.site)?.name ?? filter.site);
  const creatorName =
    filter.channel &&
    (facets.creators.find((c) => c.key === filter.channel)?.name ??
      filter.channel);
  const dateLabel = filter.dateField === "uploaded" ? "Uploaded" : "Added";
  const dateValue = filter.year
    ? `${dateLabel} ${filter.year}${filter.month ? ` ${MONTHS[filter.month - 1]}` : ""}`
    : filter.dateField === "uploaded"
      ? "Uploaded"
      : undefined;
  const lengthValue =
    filter.length && Reflect.get(LENGTH_LABELS, filter.length);
  const active = Object.keys(filter).length;

  const buttons = (fullWidth) => (
    <>
      <FilterButton
        label="Site"
        value={siteName}
        onClick={open("site")}
        fullWidth={fullWidth}
      />
      <FilterButton
        label="Added"
        value={dateValue}
        onClick={open("date")}
        fullWidth={fullWidth}
      />
      <FilterButton
        label="Length"
        value={lengthValue}
        onClick={open("length")}
        fullWidth={fullWidth}
      />
      <FilterButton
        label="Creator"
        value={creatorName}
        onClick={open("creator")}
        fullWidth={fullWidth}
      />
      {active > 0 && (
        <Button
          size="small"
          onClick={() => onChange(NO_FILTER)}
          fullWidth={fullWidth}
        >
          Clear
        </Button>
      )}
    </>
  );

  return (
    <>
      {narrow ? (
        <Button
          size="small"
          variant={active ? "contained" : "outlined"}
          color={active ? "secondary" : "inherit"}
          endIcon={<ArrowDropDownIcon />}
          onClick={(event) => setFoldAnchor(event.currentTarget)}
          sx={{ whiteSpace: "nowrap", textTransform: "none" }}
        >
          {active ? `Filters (${active})` : "Filters"}
        </Button>
      ) : (
        <Stack direction="row" spacing={0.5} alignItems="center">
          {buttons(false)}
        </Stack>
      )}

      <Popover
        open={narrow && Boolean(foldAnchor)}
        anchorEl={foldAnchor}
        onClose={() => setFoldAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
      >
        <Stack spacing={1} sx={{ p: 1.5, minWidth: 200 }}>
          {buttons(true)}
        </Stack>
      </Popover>

      <Menu
        anchorEl={menu?.anchor}
        open={menu?.name === "site"}
        onClose={close}
      >
        <Choice
          selected={!filter.site}
          onClick={() => choose({ site: undefined })}
        >
          Any site
        </Choice>
        {facets.sites.map((s) => (
          <Choice
            key={s.site}
            selected={filter.site === s.site}
            count={s.count}
            onClick={() => choose({ site: s.site })}
          >
            {s.name}
          </Choice>
        ))}
      </Menu>

      <Menu
        anchorEl={menu?.anchor}
        open={menu?.name === "date"}
        onClose={close}
      >
        <ListSubheader>Date</ListSubheader>
        <Choice
          selected={filter.dateField !== "uploaded"}
          onClick={() => set({ dateField: undefined })}
        >
          Added
        </Choice>
        <Choice
          selected={filter.dateField === "uploaded"}
          onClick={() => set({ dateField: "uploaded" })}
        >
          Uploaded
        </Choice>
        <Divider />
        <Choice
          selected={!filter.year}
          onClick={() => choose({ year: undefined })}
        >
          Any time
        </Choice>
        {facets.years.map((y) => (
          <Choice
            key={y.year}
            selected={filter.year === y.year && !filter.month}
            count={y.count}
            onClick={() => set({ year: y.year, month: undefined })}
          >
            {String(y.year)}
          </Choice>
        ))}
        {filter.year && facets.months.length > 0 && <Divider />}
        {filter.year &&
          facets.months.map((m) => (
            <Choice
              key={m.month}
              selected={filter.month === m.month}
              count={m.count}
              onClick={() => choose({ month: m.month })}
            >
              {`${MONTHS[m.month - 1]} ${filter.year}`}
            </Choice>
          ))}
      </Menu>

      <Menu
        anchorEl={menu?.anchor}
        open={menu?.name === "length"}
        onClose={close}
      >
        <Choice
          selected={!filter.length}
          onClick={() => choose({ length: undefined })}
        >
          Any length
        </Choice>
        {facets.lengths.map((l) => (
          <Choice
            key={l.band}
            selected={filter.length === l.band}
            count={l.count}
            onClick={() => choose({ length: l.band })}
          >
            {Reflect.get(LENGTH_LABELS, l.band) ?? l.band}
          </Choice>
        ))}
      </Menu>

      <Menu
        anchorEl={menu?.anchor}
        open={menu?.name === "creator"}
        onClose={close}
        autoFocus={false}
      >
        <Box sx={{ px: 2, pb: 1 }} onKeyDown={(e) => e.stopPropagation()}>
          <TextField
            size="small"
            label="Find a creator"
            value={creatorInput}
            autoFocus
            onChange={(event) => {
              setCreatorInput(event.target.value);
              debouncedCreator(event.target.value);
            }}
          />
        </Box>
        <Choice
          selected={!filter.channel}
          onClick={() => choose({ channel: undefined })}
        >
          Any creator
        </Choice>
        {facets.creators.map((c) => (
          <Choice
            key={c.key}
            selected={filter.channel === c.key}
            count={c.count}
            onClick={() => choose({ channel: c.key })}
          >
            {c.name}
          </Choice>
        ))}
      </Menu>
    </>
  );
}

UnlistedFilters.propTypes = {
  view: PropTypes.string,
  saved: PropTypes.bool,
  filter: PropTypes.object,
  onChange: PropTypes.func.isRequired,
  reFetch: PropTypes.string,
};
