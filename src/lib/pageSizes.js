/** What every paged list labels its page-size control. */
export const PER_PAGE_LABEL = "Per page";

/**
 * The page sizes a list offers, plus the one in force when an old link named
 * a size the list no longer offers, so the control still shows it rather
 * than going blank.
 *
 * @param {ReadonlyArray<number>} offered
 * @param {number} current
 * @returns {number[]}
 */
export function pageSizeOptions(offered, current) {
  if (!Number.isInteger(current) || current <= 0 || offered.includes(current)) {
    return [...offered];
  }
  return [...offered, current].sort((a, b) => a - b);
}
