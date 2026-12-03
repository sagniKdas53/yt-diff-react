import { describe, expect, test } from "vitest";

import { pageSizeOptions } from "../../src/lib/pageSizes.js";

describe("pageSizeOptions", () => {
  test("a size on offer leaves the list as it is", () => {
    expect(pageSizeOptions([8, 16, 32, 64], 16)).toEqual([8, 16, 32, 64]);
  });
  test("an unusual page size in an old link is added in order", () => {
    expect(pageSizeOptions([8, 16, 32, 64], 1)).toEqual([1, 8, 16, 32, 64]);
    expect(pageSizeOptions([10, 25, 50], 40)).toEqual([10, 25, 40, 50]);
  });
  test("nonsense is not added", () => {
    expect(pageSizeOptions([10, 25, 50], 0)).toEqual([10, 25, 50]);
    expect(pageSizeOptions([10, 25, 50], Number.NaN)).toEqual([10, 25, 50]);
  });
});
