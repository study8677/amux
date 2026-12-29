import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { compactRules } from "../src/core/compactor/rules.js";
import { relToRoots } from "../src/core/paths.js";
import type { NormalizedEvent } from "../src/core/types.js";

const A = "/synthetic/orgA/api";
const B = "/synthetic/orgB/api";
const C = "/synthetic/orgB/web";
const ts = (i: number) => `2026-01-01T10:00:${String(i).padStart(2, "0")}Z`;
const change = (i: number, agent: string, file: string): NormalizedEvent => ({
  id: String(i), agent, sessionId: agent + "-synthetic", ts: ts(i), kind: "file_change",
  text: "", files: [{ path: file, op: "edit" }],
});
const user = (i: number, agent: string, text: string): NormalizedEvent => ({
  id: String(i), agent, sessionId: agent + "-synthetic", ts: ts(i), kind: "user_message", text,
});
const compact = (roots: string[], events: NormalizedEvent[], dirty?: string[]) => compactRules({
  project: { name: "synthetic", roots }, manual: [], events, git: dirty ? { branch: "main", dirty } : undefined,
});

describe("active-file root identity", () => {
  it("keeps same-named roots separate with their own latest actor, time and turn intent", () => {
    const result = compact([A, B], [
      user(1, "codex", "Synthetic first edit"), change(2, "codex", A + "/src/index.ts"),
      user(3, "antigravity", "Synthetic second edit"), change(4, "antigravity", B + "/src/index.ts"),
    ]);
    expect(result.activeFiles).toEqual([
      { path: "api#2/src/index.ts", intent: "Synthetic second edit", lastTouchedBy: "antigravity", ts: ts(4) },
      { path: "api#1/src/index.ts", intent: "Synthetic first edit", lastTouchedBy: "codex", ts: ts(2) },
    ]);
    expect(result.recentTurns.map((turn) => turn.files)).toEqual([["api#1/src/index.ts"], ["api#2/src/index.ts"]]);
  });

  it("aggregates repeated changes to the same lexical file and preserves its latest actor", () => {
    const result = compact([A, B], [
      change(1, "codex", A + "/src/index.ts"),
      change(2, "antigravity", B + "/src/index.ts"),
      change(3, "reviewer", A + "/src/./index.ts"),
    ]);
    expect(result.activeFiles).toEqual([
      { path: "api#1/src/index.ts", intent: "edit", lastTouchedBy: "reviewer", ts: ts(3) },
      { path: "api#2/src/index.ts", intent: "edit", lastTouchedBy: "antigravity", ts: ts(2) },
    ]);
  });

  it("retains ordinary concise paths with differently named roots or a single root", () => {
    expect(compact([A, C], [change(1, "codex", A + "/src/index.ts"), change(2, "antigravity", C + "/src/index.ts")])
      .activeFiles.map((file) => file.path)).toEqual(["web/src/index.ts", "api/src/index.ts"]);
    expect(compact([A], [change(1, "codex", A + "/src/index.ts")]).activeFiles[0].path).toBe("src/index.ts");
  });

  it("reserves natural root names, ignores duplicate root entries and keeps first-match order", () => {
    const natural = "/synthetic/orgC/api#1";
    const nested = A + "/nested";
    const roots = [A, A, B, natural, nested];
    expect(relToRoots(A + "/src/index.ts", roots)).toBe("api#2/src/index.ts");
    expect(relToRoots(B + "/src/index.ts", roots)).toBe("api#3/src/index.ts");
    expect(relToRoots(natural + "/src/index.ts", roots)).toBe("api#1/src/index.ts");
    expect(relToRoots(nested + "/index.ts", roots)).toBe("api#2/nested/index.ts");
    expect(relToRoots(nested + "/index.ts", [nested, A, B, natural])).toBe("nested/index.ts");
  });

  it("deduplicates dirty paths for the same file but retains a dirty file in the other root", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(ts(9)));
      const result = compact([A, B], [change(1, "codex", A + "/src/index.ts")], [
        "api#1/src/index.ts", "src/index.ts", "api#2/src/index.ts", "api#2/extra.ts",
      ]);
      expect(result.activeFiles).toEqual([
        { path: "api#1/src/index.ts", intent: "edit", lastTouchedBy: "codex", ts: ts(1) },
        { path: "api#2/src/index.ts", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
        { path: "api#2/extra.ts", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
      ]);
    } finally { vi.useRealTimers(); }
  });

  it("does not mistake another root's dirty prefix for a nested suffix of an active file", () => {
    const result = compact([A, B], [change(1, "codex", A + "/api#2/src/index.ts")], [
      "api#1/api#2/src/index.ts", "api#2/src/index.ts", "src/index.ts",
    ]);
    expect(result.activeFiles.map(({ path, lastTouchedBy }) => [path, lastTouchedBy])).toEqual([
      ["api#1/api#2/src/index.ts", "codex"], ["api#2/src/index.ts", "git"],
    ]);
  });

  it("deduplicates generated labels for overlapping roots by their first-match display", () => {
    const nested = A + "/nested/api";
    const result = compact([A, nested], [change(1, "codex", nested + "/src/index.ts")], [
      "api#2/src/index.ts", "api#1/nested/api/src/index.ts", "api#2/extra.ts", "api#1/nested/api/extra.ts",
    ]);
    expect(result.activeFiles.map(({ path, lastTouchedBy }) => [path, lastTouchedBy])).toEqual([
      ["api#1/nested/api/src/index.ts", "codex"], ["api#1/nested/api/extra.ts", "git"],
    ]);
  });

  it("keeps distinct suffix-related files in single-root summaries while deduplicating identical paths", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(ts(9)));
      const result = compact([A], [
        user(1, "codex", "Edit nested config"),
        change(2, "codex", A + "/src/config.ts"),
      ], ["config.ts", "src/config.ts", "docs/readme.md"]);
      expect(result.activeFiles).toEqual([
        { path: "src/config.ts", intent: "Edit nested config", lastTouchedBy: "codex", ts: ts(2) },
        { path: "config.ts", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
        { path: "docs/readme.md", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
      ]);
    } finally { vi.useRealTimers(); }
  });

  it("deduplicates Windows-style backslash paths against git dirty paths without merging distinct files", () => {
    vi.useFakeTimers();
    const sepDescriptor = Object.getOwnPropertyDescriptor(path, "sep")!;
    const relSpy = vi.spyOn(path, "relative").mockImplementation((from, to) =>
      path.posix.relative(from, to).replace(/\//g, "\\"),
    );
    Object.defineProperty(path, "sep", { ...sepDescriptor, value: "\\" });
    try {
      vi.setSystemTime(new Date(ts(9)));
      const result = compact([A], [
        user(1, "codex", "Edit nested config"),
        change(2, "codex", A + "/src/config.ts"),
      ], ["config.ts", "src/config.ts", "src/other/config.ts", "docs/readme.md"]);
      expect(result.activeFiles).toEqual([
        { path: "src\\config.ts", intent: "Edit nested config", lastTouchedBy: "codex", ts: ts(2) },
        { path: "config.ts", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
        { path: "src/other/config.ts", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
        { path: "docs/readme.md", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
      ]);
    } finally {
      Object.defineProperty(path, "sep", sepDescriptor);
      relSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it("keeps literal-backslash filenames distinct from slash paths on POSIX", () => {
    vi.useFakeTimers();
    const sepDescriptor = Object.getOwnPropertyDescriptor(path, "sep")!;
    const relSpy = vi.spyOn(path, "relative").mockImplementation((from, to) =>
      path.posix.relative(from, to),
    );
    Object.defineProperty(path, "sep", { ...sepDescriptor, value: "/" });
    try {
      vi.setSystemTime(new Date(ts(9)));
      const result = compact([A], [
        user(1, "codex", "Edit literal backslash file"),
        change(2, "codex", A + "/src\\config.ts"),
      ], ["src/config.ts", "src\\config.ts"]);
      expect(result.activeFiles).toEqual([
        { path: "src\\config.ts", intent: "Edit literal backslash file", lastTouchedBy: "codex", ts: ts(2) },
        { path: "src/config.ts", intent: "未提交改动（git）", lastTouchedBy: "git", ts: new Date(ts(9)).toISOString() },
      ]);
    } finally {
      Object.defineProperty(path, "sep", sepDescriptor);
      relSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});
