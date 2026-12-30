import { stripVTControlCharacters } from "node:util";
import { describe, expect, it, vi } from "vitest";
import type { Action, Plan } from "../src/projects/reconcile.js";
import { describeSyncPlan } from "../src/projects/sync-preview.js";

const skipped = [{ key: "p_skipped", name: "fixture-project", reason: "missing root" }];
const plan = (overrides: Partial<Plan> = {}): Plan => ({
  registry: [], actions: [], heldDeletes: [], removed: [], skipped: [], ...overrides,
});
const create: Action = { type: "create", key: "p_create", harness: "codex", name: "created", roots: ["/fixture"], peers: {} };
const held: Action = { type: "delete", key: "p_held", harness: "codex", name: "held", id: "fake", reason: "threshold" };
function render(input: Plan, dryRun = true) {
  const describeAction = vi.fn((a: Action) => a.type);
  const lines = describeSyncPlan(input, dryRun, describeAction).map(stripVTControlCharacters);
  return { lines, describeAction };
}

describe("sync plan preview", () => {
  it("shows skipped project count, names and recorded reasons even without planned changes", () => {
    const { lines, describeAction } = render(plan({ skipped: [...skipped, { key: "other", name: "second", reason: "excluded" }] }));
    expect(lines).toEqual([
      "项目对齐计划 · 共 0 项变更 (预览)",
      "\n跳过的项目（2）：",
      "  fixture-project  missing root",
      "  second  excluded",
    ]);
    expect(describeAction).not.toHaveBeenCalled();
  });

  it("retains planned and held operations alongside skipped projects", () => {
    const { lines, describeAction } = render(plan({ actions: [create], heldDeletes: [held], skipped }));
    expect(lines).toEqual([
      "项目对齐计划 · 共 1 项变更 (预览)",
      "  create",
      "\n安全保护：以下 1 个删除操作超过单次阈值，已被暂停：",
      "  delete",
      "请手动确认无误后执行 `amux projects sync --yes --force-delete` 强制放行。",
      "\n跳过的项目（1）：",
      "  fixture-project  missing root",
    ]);
    expect(describeAction.mock.calls).toEqual([[create], [held]]);
  });

  it("does not add a skipped section for zero-skipped or non-preview plans", () => {
    expect(render(plan({ actions: [create] })).lines).toEqual([
      "项目对齐计划 · 共 1 项变更 (预览)", "  create",
    ]);
    expect(render(plan({ skipped }), false).lines).toEqual(["项目对齐计划 · 共 0 项变更"]);
  });
});
