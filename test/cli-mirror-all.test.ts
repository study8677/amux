import { Command } from "commander";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listProjects: vi.fn(),
  mirror: vi.fn(),
  reconcile: vi.fn(),
}));

vi.mock("../src/core/engine.js", () => ({ listContextProjects: mocks.listProjects }));
vi.mock("../src/mirror/index.js", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/mirror/index.js")>(),
  mirrorLatestSession: mocks.mirror,
  reconcileMirrorDuplicates: mocks.reconcile,
}));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.reconcile.mockResolvedValue({ antigravityDeleted: 0, codexArchived: 0 });
});

afterEach(() => vi.restoreAllMocks());

it.each([
  { label: "all skipped", outcomes: ["skipped", "empty"], mirrored: 0, skipped: 2, failed: 0 },
  { label: "all successful", outcomes: ["success", "success"], mirrored: 2, skipped: 0, failed: 0 },
  { label: "mixed", outcomes: ["failed", "success", "duplicate", "skipped", "empty"], mirrored: 1, skipped: 2, failed: 1 },
  { label: "all failed", outcomes: ["failed", "failed"], mirrored: 0, skipped: 0, failed: 2 },
])("reports $label batch outcomes", async ({ outcomes, mirrored, skipped, failed }) => {
  const { EmptyMirrorSessionError } = await import("../src/mirror/index.js");
  const roots = outcomes.map((_, index) => `/synthetic/workspace-${index}`);
  mocks.listProjects.mockResolvedValue([{ name: "Synthetic", roots }, { name: "No roots", roots: [] }]);

  for (const [index, outcome] of outcomes.entries()) {
    if (outcome === "empty") {
      mocks.mirror.mockRejectedValueOnce(new EmptyMirrorSessionError("No synthetic session"));
    } else if (outcome === "failed") {
      mocks.mirror.mockRejectedValueOnce(new Error("Synthetic mirror failure"));
    } else {
      mocks.mirror.mockResolvedValueOnce({
        sourceSessionId: outcome === "duplicate" ? "source-1" : `source-${index}`,
        targetAgent: "antigravity",
        title: "Synthetic session",
        turnCount: 1,
        skipped: outcome === "skipped",
      });
    }
  }

  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const originalParse = Command.prototype.parseAsync;
  const parse = vi.spyOn(Command.prototype, "parseAsync").mockImplementation(function (this: Command) {
    return originalParse.call(this, ["mirror", "--all", "--from", "codex", "--to", "antigravity"], { from: "user" });
  });
  await import("../src/cli.js");
  await parse.mock.results[0].value;

  expect(mocks.mirror.mock.calls).toEqual(roots.map((workspacePath) => [{ workspacePath, source: "codex", target: "antigravity" }]));
  expect(log.mock.calls.filter(([line]) => line.includes("成功克隆到"))).toHaveLength(mirrored);
  const summary = log.mock.lastCall?.[0];
  expect(summary).toContain(failed ? "✖ 全量镜像有失败" : "✔ 全量镜像完成");
  expect(summary).toContain(`新增/更新 ${mirrored} 个会话，跳过 ${skipped} 个，失败 ${failed} 个`);
});
