import { FirstPage as FirstPageIcon } from "@mui/icons-material";
import { KeyboardArrowLeft } from "@mui/icons-material";
import { KeyboardArrowRight } from "@mui/icons-material";
import { LastPage as LastPageIcon } from "@mui/icons-material";
import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import { useTheme } from "@mui/material/styles";
import PropTypes from "prop-types";
import Select from "@mui/material/Select";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import { useState } from "react";

/** Past this many pages a menu of every page number is too long to use. */
const MENU_PAGE_LIMIT = 50;

/**
 * The page box for a long list: type a page and press Enter, or leave the
 * field. Out-of-range numbers go to the nearest end, so 999 is the last page
 * and 0 the first.
 */
function PageNumberField({ page, pageCount, onPageChange }) {
  const [draft, setDraft] = useState(/** @type {?string} */ (null));
  const commit = () => {
    if (draft === null) return;
    const typed = Number.parseInt(draft, 10);
    setDraft(null);
    if (Number.isNaN(typed)) return;
    const target = Math.min(pageCount, Math.max(1, typed)) - 1;
    if (target !== page) onPageChange(null, target);
  };
  return (
    <TextField
      type="number"
      variant="standard"
      size="small"
      value={draft ?? String(page + 1)}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
      }}
      inputProps={{
        "aria-label": "page number",
        min: 1,
        max: pageCount,
        style: { width: `${String(pageCount).length + 2}ch` },
      }}
      sx={{ m: 0, p: 0, verticalAlign: "middle" }}
    />
  );
}

PageNumberField.propTypes = {
  page: PropTypes.number.isRequired,
  pageCount: PropTypes.number.isRequired,
  onPageChange: PropTypes.func.isRequired,
};

export default function TablePaginationActions({
  count,
  page,
  rowsPerPage,
  onPageChange,
}) {
  const theme = useTheme();
  const pageCount = Math.max(1, Math.ceil(count / rowsPerPage));

  const handleFirstPageButtonClick = (event) => {
    onPageChange(event, 0);
  };

  const handleBackButtonClick = (event) => {
    onPageChange(event, page - 1);
  };

  const handleNextButtonClick = (event) => {
    onPageChange(event, page + 1);
  };

  const handleLastPageButtonClick = (event) => {
    onPageChange(event, Math.max(0, Math.ceil(count / rowsPerPage) - 1));
  };

  return (
    <Box sx={{ flexShrink: 0, m: 0, p: 0 }}>
      <IconButton
        onClick={handleFirstPageButtonClick}
        disabled={page === 0}
        aria-label="first page"
      >
        {theme.direction === "rtl" ? <LastPageIcon /> : <FirstPageIcon />}
      </IconButton>
      <IconButton
        onClick={handleBackButtonClick}
        disabled={page === 0}
        aria-label="previous page"
      >
        {theme.direction === "rtl" ? (
          <KeyboardArrowRight />
        ) : (
          <KeyboardArrowLeft />
        )}
      </IconButton>
      {/* <Typography variant="body2"
                sx={{ m: 0, p: 0, display: 'inline-block' }}>
                    {page + 1} / {Math.max(1, Math.ceil(count / rowsPerPage))}
            </Typography> */}
      {pageCount > MENU_PAGE_LIMIT ? (
        <PageNumberField
          page={page}
          pageCount={pageCount}
          onPageChange={onPageChange}
        />
      ) : (
        <Select
          value={page + 1}
          onChange={(e) => {
            const newPage = Math.max(
              0,
              Math.min(Math.ceil(count / rowsPerPage) - 1, e.target.value - 1),
            );
            onPageChange(null, newPage);
          }}
          inputProps={{
            "aria-label": "page number",
          }}
          sx={{ m: 0, p: 0 }}
          autoWidth
          variant="standard"
        >
          {Array.from(
            { length: Math.max(1, Math.ceil(count / rowsPerPage)) },
            (_, i) => i + 1,
          ).map((pageNum) => (
            <MenuItem key={pageNum} value={pageNum}>
              {pageNum}
            </MenuItem>
          ))}
        </Select>
      )}
      <IconButton
        onClick={handleNextButtonClick}
        disabled={page >= Math.ceil(count / rowsPerPage) - 1}
        aria-label="next page"
      >
        {theme.direction === "rtl" ? (
          <KeyboardArrowLeft />
        ) : (
          <KeyboardArrowRight />
        )}
      </IconButton>
      <IconButton
        onClick={handleLastPageButtonClick}
        disabled={page >= Math.ceil(count / rowsPerPage) - 1}
        aria-label="last page"
      >
        {theme.direction === "rtl" ? <FirstPageIcon /> : <LastPageIcon />}
      </IconButton>
    </Box>
  );
}

TablePaginationActions.propTypes = {
  count: PropTypes.number.isRequired,
  onPageChange: PropTypes.func.isRequired,
  page: PropTypes.number.isRequired,
  rowsPerPage: PropTypes.number.isRequired,
};
