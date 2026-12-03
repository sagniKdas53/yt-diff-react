import { Typography } from "@mui/material";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import MenuItem from "@mui/material/MenuItem";
import Select from "@mui/material/Select";
import TextField from "@mui/material/TextField";
import PropTypes from "prop-types";
import { useContext, useState } from "react";

import { NotificationContext } from "../contexts/NotificationContext";
import { useApiClient } from "../hooks/useApiClient.js";

/** A backlog smaller than this is not worth mentioning on submit. */
const QUEUE_DEPTH_NOTICE_THRESHOLD = 5;

/**
 * The Add dialog: paste links, pick a Watch mode, submit to `/list`.
 *
 * Its own component so that it stays reachable whichever list the left panel
 * shows. It used to live inside the playlists table, so in Unlisted mode,
 * where that table is not mounted, the Add button had nothing to open.
 */
export default function AddUrlsDialog({
  open,
  onClose,
  rowsPerPageSubList,
  setRowsPerPageSubList,
}) {
  const { setSnack } = useContext(NotificationContext);
  const api = useApiClient();
  const [urlList, setUrlList] = useState("");
  const [watch, setWatch] = useState("N/A");

  const handleClose = onClose;
  const updateUrls = (event) => {
    setUrlList(event.target.value);
  };

  const clearUrlList = () => {
    setUrlList("");
    onClose();
    setWatch("N/A");
  };

  const submitUrlList = async () => {
    onClose();
    const valid = Array.from(
      new Set(urlList.trim().split("\n").filter(validate)),
    );
    try {
      // This response is sent for only the first item ie: 0th item
      await postUrlList(valid);
      //console.log("Response: ", response);
    } catch (_error) {
      setSnack("Invalid URL format", "error");
    }
    setUrlList("");
    setWatch("N/A");
  };

  const validate = (element) => {
    try {
      const url = new URL(element);
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        setSnack("Invalid URL", "error");
        return false;
      }
    } catch (_error) {
      setSnack("Invalid URL format", "error");
      return false;
    }
    return true;
  };

  const postUrlList = async (urlList) => {
    try {
      const json_data = await api.post("/list", {
        urlList: urlList,
        // This is to make sure that we can get the requested amount + 1 so that we can paginate properly
        chunkSize: rowsPerPageSubList + 1,
        monitoringType: watch,
        sleep: true,
      });

      // queueDepthBefore counts what was already pending when this submission
      // landed — the user's own items are not included. Worth mentioning only
      // when there is a real backlog (a batch re-index, typically); submitting
      // a handful into an empty queue needs no explanation.
      const queuedAhead = json_data.queueDepthBefore ?? 0;
      if (queuedAhead > QUEUE_DEPTH_NOTICE_THRESHOLD) {
        setSnack(`Added to listing queue — ${queuedAhead} ahead`, "info");
      }
      return json_data;
    } catch (error) {
      if (error.status === 429) {
        setSnack(
          "Too many requests. Please wait before queuing more.",
          "error",
        );
      }
      // A dead session has already been reported once, by apiFetch.
      return {};
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      fullWidth
      sx={{
        zIndex: 100,
        // this passes the width to the parent container and paper
        "& .MuiDialog-container": {
          "& .MuiPaper-root": {
            width: "100%",
            minWidth: "300px",
          },
        },
      }}
    >
      <DialogTitle sx={{ paddingBlockEnd: 0 }}>Add</DialogTitle>
      <DialogContent sx={{ m: 0, paddingBlockEnd: 0 }}>
        <TextField
          id="standard-multiline-static"
          label="Url List"
          fullWidth
          multiline
          rows={
            urlList.split("\n").length < 12
              ? urlList.split("\n").length < 6
                ? 6
                : urlList.split("\n").length
              : 12
          }
          value={urlList}
          variant="standard"
          onChange={updateUrls}
        />
      </DialogContent>
      <DialogActions>
        <Box sx={{ m: 0, p: 0, flexDirection: { xs: "column", sm: "row" } }}>
          <FormControl
            variant="standard"
            sx={{
              m: 0,
              minWidth: 80,
              minHeight: 45,
              paddingInlineStart: "24px",
              paddingInlineEnd: { xs: "12px" },
            }}
            size="small"
          >
            <InputLabel
              id="dialog-watch-label"
              sx={{
                paddingInlineStart: "24px",
                paddingInlineEnd: { xs: "12px" },
              }}
            >
              Watch mode:
            </InputLabel>
            <Select
              labelId="dialog-watch-label"
              id="dialog-watch-select"
              value={watch}
              label="Watch"
              onChange={(event) => setWatch(event.target.value)}
            >
              <MenuItem value={"N/A"}>N/A</MenuItem>
              <MenuItem value={"Start"}>Start</MenuItem>
              <MenuItem value={"End"}>End</MenuItem>
              <MenuItem value={"Refresh"}>Refresh</MenuItem>
            </Select>
          </FormControl>
          <FormControl
            variant="standard"
            sx={{
              m: 0,
              minWidth: 80,
              minHeight: 45,
              paddingInlineStart: "24px",
              paddingInlineEnd: { xs: "12px" },
            }}
            size="small"
          >
            <InputLabel
              id="dialog-watch-label-rows-per-page"
              sx={{
                paddingInlineStart: "24px",
                paddingInlineEnd: { xs: "12px" },
              }}
            >
              Rows per page:
            </InputLabel>
            <Select
              labelId="dialog-watch-label-rows-per-page"
              id="dialog-watch-select-rows-per-page"
              value={rowsPerPageSubList}
              label="Rows per page"
              onChange={(event) => setRowsPerPageSubList(event.target.value)}
            >
              <MenuItem value={1}>1</MenuItem>
              <MenuItem value={8}>8</MenuItem>
              <MenuItem value={16}>16</MenuItem>
              <MenuItem value={32}>32</MenuItem>
              <MenuItem value={64}>64</MenuItem>
            </Select>
          </FormControl>
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <Button
          variant="contained"
          onClick={clearUrlList}
          sx={{ float: "right" }}
        >
          <Typography variant="button">Clear</Typography>
        </Button>
        <Box sx={{ m: 0, paddingInlineEnd: { xs: "12px", sm: "24px" } }}>
          <Button
            variant="contained"
            onClick={submitUrlList}
            sx={{ float: "right" }}
          >
            <Typography variant="button">Submit</Typography>
          </Button>
        </Box>
      </DialogActions>
    </Dialog>
  );
}

AddUrlsDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  rowsPerPageSubList: PropTypes.number.isRequired,
  setRowsPerPageSubList: PropTypes.func.isRequired,
};
