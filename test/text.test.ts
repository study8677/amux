import { describe, expect, it } from "vitest";
import { firstParagraph, sentences, stripMarkdownNoise, truncate } from "../src/core/text.js";

describe("sentences", () => {
  it.each([
    ["404 errors now trigger fallback.", "404 errors now trigger fallback."],
    ["500 errors now trigger fallback.", "500 errors now trigger fallback."],
    ["3.12.1 is required for builds.", "3.12.1 is required for builds."],
    ["429 限流时必须等待重试。", "429 限流时必须等待重试。"],
    ["- 404 errors now trigger fallback.", "404 errors now trigger fallback."],
    ["* 3.12.1 is required for builds.", "3.12.1 is required for builds."],
    ["> - 429 限流时必须等待重试。", "429 限流时必须等待重试。"],
    ["0.75 is the minimum threshold.", "0.75 is the minimum threshold."],
    ["-42 is an invalid offset.", "-42 is an invalid offset."],
    ["2026-12-24 is the deadline.", "2026-12-24 is the deadline."],
  ])("preserves meaningful leading content in %s", (input, expected) => {
    expect(sentences(input)).toEqual([expected]);
  });

  it("strips genuine list and quote prefixes before splitting sentences", () => {
    expect(sentences("1. Fix the failing build\n2) Add documentation\n  * 3. 更新构建说明。\n> 123456. Verify the results.")).toEqual([
      "Fix the failing build",
      "Add documentation",
      "更新构建说明。",
      "Verify the results.",
    ]);
  });

  it("keeps sentence splitting and table filtering", () => {
    expect(sentences("1. Fix the build. Verify the patch.\n| Status |\n429 必须重试！500 errors now trigger fallback.")).toEqual([
      "Fix the build.",
      "Verify the patch.",
      "429 必须重试！",
      "500 errors now trigger fallback.",
    ]);
  });
});

describe("stripMarkdownNoise", () => {
  it.each([
    ["#123 fixes rendering", "#123 fixes rendering"],
    ["#include <vector>", "#include <vector>"],
    ["#abc123", "#abc123"],
  ])("preserves meaningful leading hash characters in %s", (input, expected) => {
    expect(stripMarkdownNoise(input)).toBe(expected);
  });

  it.each([
    ["# Heading", "Heading"],
    ["## Status", "Status"],
  ])("strips Markdown heading markers in %s", (input, expected) => {
    expect(stripMarkdownNoise(input)).toBe(expected);
  });

  it("strips empty Markdown headings so firstParagraph keeps the actual objective", () => {
    expect(stripMarkdownNoise("###\n\nFix rendering")).toBe("Fix rendering");
    expect(firstParagraph("###\n\nFix rendering")).toBe("Fix rendering");
  });
});

describe("truncate", () => {
  it("does not split an emoji surrogate pair at the boundary", () => {
    const out = truncate("a".repeat(10) + "😀" + "b".repeat(20), 12);
    expect(out).toBe("a".repeat(10) + "…");
    expect(out.isWellFormed()).toBe(true);
  });
  it("does not split supplementary-plane Han at the boundary", () => {
    const out = truncate("a".repeat(10) + "𐮷" + "b".repeat(20), 12);
    expect(out).toBe("a".repeat(10) + "…");
    expect(out.isWellFormed()).toBe(true);
  });
  it("keeps ASCII and BMP Chinese truncation unchanged", () => {
    expect(truncate("abcdefghijklmnop", 10)).toBe("abcdefghi…");
    expect(truncate("中文摘要内容继续延伸", 6)).toBe("中文摘要内…");
  });
});
