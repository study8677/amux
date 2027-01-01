import { describe, expect, it } from "vitest";
import { reportAppliedProjectChanges, type AppliedProjectChange } from "../src/cli.js";

const change = (name: string, ok: boolean, error?: string): AppliedProjectChange => ({
  action: { type: "create", harness: "codex", key: name, name, roots: [`/mock/${name}`], peers: {} },
  ok,
  error,
});

function report(applied: AppliedProjectChange[]) {
  const lines: string[] = [];
  const status = reportAppliedProjectChanges(applied, ["mock hint"], (line) => lines.push(line));
  return { status, output: lines.join("\n") };
}

describe("project sync result status", () => {
  it.each([
    ["success then failure", [change("alpha", true), change("beta", false, "mock failure")]],
    ["failure then success", [change("beta", false, "mock failure"), change("alpha", true)]],
    [
      "all failed",
      [change("alpha", false, "first mock failure"), change("beta", false, "second mock failure")],
    ],
  ])("returns failure for %s and preserves output and hints", (_name, applied) => {
    const result = report(applied);
    expect(result.status).toBe(1);
    expect(result.output).toContain("变更执行失败");
    expect(result.output).toContain("mock failure");
    expect(result.output).toContain("mock hint");
  });

  it.each([
    ["all successful", [change("alpha", true), change("beta", true)]],
    ["no applied changes", []],
  ])("returns success for %s", (_name, applied) => {
    const result = report(applied);
    expect(result.status).toBe(0);
    expect(result.output).toContain("已成功应用变更");
    expect(result.output).toContain("mock hint");
  });
});
