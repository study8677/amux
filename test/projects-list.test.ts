import { afterEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "../src/projects/reconcile.js";

const { syncProjects } = vi.hoisted(() => ({ syncProjects: vi.fn() }));
vi.mock("../src/projects/sync.js", () => ({
  syncProjects,
  loadRegistry: () => ({ initialized: true }),
  REGISTRY_FILE: "/fictional/registry.json",
}));
vi.mock("../src/harness/registry.js", () => ({ getHarnesses: () => [] }));

const previousArgv = process.argv;
afterEach(() => {
  process.argv = previousArgv;
  vi.restoreAllMocks();
  syncProjects.mockReset();
});

async function preview(plan: Plan) {
  vi.resetModules();
  syncProjects.mockResolvedValue({ plan, applied: [], hints: [], current: {} });
  process.argv = ["node", "amux", "projects", "list"];
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  await import("../src/cli.js");
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(
    2 + plan.skipped.length + Number(plan.skipped.length > 0) +
    (plan.actions.length ? plan.actions.length + 1 : 0)
  ));
  expect(syncProjects).toHaveBeenCalledExactlyOnceWith({ apply: false });
  return log.mock.calls.flat().join("\n");
}

const emptyPlan: Plan = { registry: [], actions: [], heldDeletes: [], removed: [], skipped: [] };
const skipped = [{ key: "fictional", name: "Fictional", reason: "根目录在磁盘上已不存在" }];

describe("projects list preview", () => {
  it("reports skipped projects rather than claiming complete alignment", async () => {
    const output = await preview({ ...emptyPlan, skipped });
    expect(output).toContain("跳过的项目（1）");
    expect(output).toContain("暂无待执行变更，但有项目被跳过");
    expect(output).not.toContain("两端项目已完全对齐");
  });

  it("preserves the all-aligned message for an empty plan without skips", async () => {
    expect(await preview(emptyPlan)).toContain("两端项目已完全对齐，无需操作");
  });

  it("retains pending-action details when some projects are skipped", async () => {
    const plan: Plan = {
      ...emptyPlan,
      skipped,
      actions: [{ type: "create", harness: "codex", key: "another", name: "Another", roots: ["/fictional/another"], peers: {} }],
    };
    const output = await preview(plan);
    expect(output).toContain("跳过的项目（1）");
    expect(output).toContain("待执行变更（1）");
    expect(output).toContain("Another");
    expect(output).not.toContain("两端项目已完全对齐");
  });
});
