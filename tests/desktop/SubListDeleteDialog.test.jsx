import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import SubListDeleteDialog from "../../src/components/SubListDeleteDialog.jsx";

const payload = (flags) => ({
  playListUrl: "https://youtube.com/playlist?list=x",
  mappingId: "m1",
  videoUrl: "https://youtube.com/watch?v=1",
  title: "Cooking with fire",
  cleanUp: false,
  deleteVideoMappings: false,
  deleteVideosInDB: false,
  ...flags,
});

const renderDialog = (p) =>
  render(
    <SubListDeleteDialog open payload={p} onClose={vi.fn()} onConfirm={vi.fn()} />,
  );

describe("SubListDeleteDialog", () => {
  test("the delete dialog names the video", () => {
    renderDialog(payload({ cleanUp: true }));
    expect(screen.getByRole("heading", { name: "Delete Cooking with fire?" })).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("Delete downloaded files");
  });

  test("a video with no title is named by its link", () => {
    renderDialog(payload({ title: null, deleteVideoMappings: true }));
    expect(
      screen.getByRole("heading", { name: "Delete https://youtube.com/watch?v=1?" }),
    ).toBeInTheDocument();
  });

  test.each([
    ["the file", { cleanUp: true }],
    ["the row", { deleteVideoMappings: true }],
    ["both", { cleanUp: true, deleteVideoMappings: true, deleteVideosInDB: true }],
  ])("it says this can't be undone when %s goes", (_label, flags) => {
    renderDialog(payload(flags));
    expect(screen.getByText("This can't be undone.")).toBeInTheDocument();
  });

  test("Confirm hands the payload back", () => {
    const onConfirm = vi.fn();
    const p = payload({ cleanUp: true });
    render(<SubListDeleteDialog open payload={p} onClose={vi.fn()} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onConfirm).toHaveBeenCalledWith(p);
  });
});
