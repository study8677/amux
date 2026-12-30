import { describe, expect, it } from "vitest";
import { shortenHomePath } from "../src/cli-path.js";

describe("shortenHomePath", () => {
  it.each([
    ["/home/ann", "/home/ann", "~"],
    ["/home/ann", "/home/ann/work/app", "~/work/app"],
    ["C:\\Users\\ann", "C:\\Users\\ann", "~"],
    ["C:\\Users\\ann", "C:\\Users\\ann\\work\\app", "~\\work\\app"],
    ["C:\\Users\\ann", "C:\\Users\\ann/work/app", "~/work/app"],
    ["/", "/work/app", "~/work/app"],
    ["C:\\", "C:\\work\\app", "~\\work\\app"],
  ])("abbreviates home %s in %s and preserves separators", (home, input, expected) => {
    expect(shortenHomePath(input, home)).toBe(expected);
  });

  it.each([
    ["/home/ann", "/home/anna/app"],
    ["/home/ann", "/home/ann-work/app"],
    ["C:\\Users\\ann", "C:\\Users\\anna\\app"],
    ["C:\\Users\\ann", "C:\\Users\\ann-work\\app"],
    ["/home/ann", "/home/ann\\work/app"],
  ])("keeps siblings of %s absolute in %s", (home, input) => {
    expect(shortenHomePath(input, home)).toBe(input);
  });
});
