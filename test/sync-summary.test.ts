import { describe, expect, it } from "vitest";
import { syncResultSummary } from "../src/projects/sync-summary.js";

const ok = { ok: true };
const bad = { ok: false };
const registry = "~/.amux/registry.json";

describe("syncResultSummary", () => {
  it("says no project changes were applied when there were no actions", () => {
    const summary = syncResultSummary([], registry);
    expect(summary.tone).toBe("info");
    expect(summary.text).toContain("没有需要应用的项目变更");
    expect(summary.text).toContain(`统一注册表已写入 ${registry}`);
    expect(summary.text).not.toContain("已成功应用");
  });

  it("reports a held-only run the same way, since nothing was applied", () => {
    // The caller prints the held-delete notice separately; the summary only
    // sees the empty applied list and must not claim a successful apply.
    const summary = syncResultSummary([], registry);
    expect(summary.text).toContain("没有需要应用的项目变更");
  });

  it("reports successful changes with their count", () => {
    const summary = syncResultSummary([ok, ok], registry);
    expect(summary.tone).toBe("success");
    expect(summary.text).toContain("已成功应用 2 项变更");
    expect(summary.text).toContain(`统一注册表已写入 ${registry}`);
  });

  it("distinguishes partial failures from total failures", () => {
    const partial = syncResultSummary([ok, bad, bad], registry);
    expect(partial.tone).toBe("failure");
    expect(partial.text).toContain("有 2 项变更执行失败");
    expect(partial.text).toContain("1 项已成功应用");

    const total = syncResultSummary([bad, bad], registry);
    expect(total.tone).toBe("failure");
    expect(total.text).toContain("2 项变更全部执行失败");
    expect(total.text).not.toContain("已成功应用");
  });
});
