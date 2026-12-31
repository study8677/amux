import { Command } from "commander";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Plan } from "../src/projects/reconcile.js";

const syncProjects = vi.hoisted(() => vi.fn());
vi.mock("../src/projects/sync.js", () => ({
  syncProjects,
  loadRegistry: () => ({ initialized: true }),
  REGISTRY_FILE: "/mock/registry.json",
}));
vi.mock("../src/harness/registry.js", () => ({ getHarnesses: () => [] }));

const argv = process.argv;
afterEach(() => {
  process.argv = argv;
  vi.restoreAllMocks();
  syncProjects.mockReset();
});

async function list(changes: Partial<Plan>) {
  vi.resetModules();
  const plan: Plan = { registry: [], actions: [], heldDeletes: [], removed: [], skipped: [], ...changes };
  syncProjects.mockResolvedValue({ plan, applied: [], hints: [], current: {} });
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const parse = vi.spyOn(Command.prototype, "parseAsync");
  process.argv = ["node", "amux", "projects", "list"];
  await import("../src/cli.js");
  await parse.mock.results[0].value;
  expect(syncProjects).toHaveBeenCalledExactlyOnceWith({ apply: false });
  return log.mock.calls.flat().join("\n");
}

const heldDeletes: Plan["heldDeletes"] = ["Atlas", "Orchid"].map((name) => ({
  type: "delete", harness: "codex", key: name, id: name, name, reason: "已从另一端移除",
}));
const actions: Plan["actions"] = [
  { type: "create", harness: "codex", key: "new", name: "Meadow", roots: ["/mock/meadow"], peers: {} },
];

describe("projects list held deletions", () => {
  it("reports alignment when there are no changes", async () => {
    const output = await list({});
    expect(output).toContain("两端项目已完全对齐");
    expect(output).not.toContain("已暂停");
  });

  it("shows each held project without claiming alignment or offering an ordinary sync", async () => {
    const output = await list({ heldDeletes });
    expect(output).toContain("2 个删除操作已暂停，未执行");
    expect(output).toContain("Atlas");
    expect(output).toContain("Orchid");
    expect(output).not.toContain("两端项目已完全对齐");
    expect(output).not.toContain("amux projects sync");
  });

  it("keeps the normal action summary when nothing is held", async () => {
    const output = await list({ actions });
    expect(output).toContain("待执行变更（1）");
    expect(output).toContain("Meadow");
    expect(output).toContain("amux projects sync --yes");
    expect(output).not.toContain("已暂停");
  });

  it("separates held deletions from ordinary actions and skipped projects", async () => {
    const skipped = [{ key: "old", name: "Grove", reason: "根目录不存在" }];
    const output = await list({ actions, heldDeletes, skipped });
    expect(output).toContain("跳过的项目（1）");
    expect(output).toContain("Grove");
    expect(output).toContain("根目录不存在");
    expect(output).toContain("2 个删除操作已暂停，未执行");
    expect(output).toContain("Atlas");
    expect(output).toContain("Orchid");
    expect(output).toContain("待执行变更（1）");
    expect(output).toContain("Meadow");
    expect(output).toContain("amux projects sync --yes");
    expect(output).not.toContain("两端项目已完全对齐");
  });
});
