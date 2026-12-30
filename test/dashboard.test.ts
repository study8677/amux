import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn(() => "node /project/amux/dist/cli.js daemon run --quiet") }));

const home = fs.mkdtempSync(path.join(os.tmpdir(), "amux-dashboard-"));
const previousHome = process.env.AMUX_HOME;
let status: typeof import("../src/dashboard/status.js").getDashboardStatus;
let startDashboard: typeof import("../src/dashboard/index.js").startDashboard;
const now = Date.now();
const write = (file: string, value: unknown) => fs.writeFileSync(path.join(home, file), JSON.stringify(value));

beforeAll(async () => {
  process.env.AMUX_HOME = home;
  vi.resetModules();
  status = (await import("../src/dashboard/status.js")).getDashboardStatus;
  startDashboard = (await import("../src/dashboard/index.js")).startDashboard;
});
beforeEach(() => {
  vi.mocked(execFileSync).mockReturnValue("node /project/amux/dist/cli.js daemon run --quiet");
  for (const file of fs.readdirSync(home)) fs.rmSync(path.join(home, file), { recursive: true });
});
afterAll(() => {
  if (previousHome === undefined) delete process.env.AMUX_HOME;
  else process.env.AMUX_HOME = previousHome;
  fs.rmSync(home, { recursive: true });
});

function healthyDaemon() {
  fs.writeFileSync(path.join(home, "daemon.pid"), String(process.pid));
  write("daemon-health.json", { pid: process.pid, heartbeatAt: new Date(now).toISOString() });
}

describe("dashboard health evidence", () => {
  it("reports a stopped daemon when only an old heartbeat remains", () => {
    write("daemon-health.json", { pid: process.pid, heartbeatAt: new Date(now).toISOString() });
    expect(status(now).state).toBe("stopped");
  });
  it("requires a fresh heartbeat belonging to the live daemon", () => {
    healthyDaemon();
    expect(status(now).state).toBe("running");
    expect(status(now + 46000).state).toBe("degraded");
    write("daemon-health.json", { pid: process.pid + 1, heartbeatAt: new Date(now).toISOString() });
    expect(status(now).state).toBe("degraded");
  });
  it("shows recent sync failures as degraded even with a live heartbeat", () => {
    healthyDaemon();
    write("daemon-health.json", { pid: process.pid, heartbeatAt: new Date(now).toISOString(), lastErrorAt: new Date(now).toISOString(), lastError: "mirror failed" });
    expect(status(now).state).toBe("degraded");
  });
  it("does not accept an unrelated process reusing the PID", () => {
    healthyDaemon();
    vi.mocked(execFileSync).mockReturnValue("node some-other-server.js");
    expect(status(now).state).toBe("stopped");
  });
  it("keeps a failed project degraded when another project succeeds", () => {
    healthyDaemon();
    const failed = { timestamp: new Date(now - 1000).toISOString(), status: "error", sourceAgent: "codex", workspacePath: "/project-a", error: "native read failed" };
    const succeeded = { timestamp: new Date(now).toISOString(), status: "success", sourceAgent: "codex", workspacePath: "/project-b", nativeReadbackVerified: true };
    write("daemon-health.json", { pid: process.pid, heartbeatAt: new Date(now).toISOString(), lastErrorAt: failed.timestamp, lastSuccessAt: succeeded.timestamp });
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), [failed, succeeded].map((event) => JSON.stringify(event)).join("\n"));
    expect(status(now).state).toBe("degraded");
    expect(status(now).unresolvedErrors).toHaveLength(1);
    expect(status(now).events[0].nativeReadbackVerified).toBe(true);
    fs.appendFileSync(path.join(home, "mirror-events.jsonl"), "\n" + JSON.stringify({ ...succeeded, workspacePath: "/project-a" }));
    expect(status(now).state).toBe("running");
  });
  it("keeps each direction's failure separate within one project", () => {
    healthyDaemon();
    const events = [
      { timestamp: new Date(now - 1000).toISOString(), status: "error", sourceAgent: "codex", workspacePath: "/project-a" },
      { timestamp: new Date(now).toISOString(), status: "success", sourceAgent: "antigravity", workspacePath: "/project-a" },
    ];
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), events.map((event) => JSON.stringify(event)).join("\n"));
    expect(status(now).state).toBe("degraded");
  });
  it("keeps historical records distinct from current successful writes", () => {
    write("mirror-state.json", { sourceSyncMap: { old: { targetAgent: "codex", targetSessionId: "target", turnCount: 2, updatedAt: now - 10000 } } });
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), JSON.stringify({ timestamp: new Date(now).toISOString(), status: "error", error: "timeout" }) + '\n{"partial":');
    const result = status(now);
    expect(result.events.map((event) => event.status)).toEqual(["error", "historical"]);
    expect(result.lastMirrorAt).toBe(new Date(now - 10000).toISOString());
  });
  it("skips historical events with missing, invalid, and out-of-range timestamps", () => {
    const validOld = { timestamp: new Date(now - 2000).toISOString(), status: "success", workspacePath: "/project-a" };
    const validMid = { timestamp: new Date(now - 1000).toISOString(), status: "error", workspacePath: "/project-b" };
    const validNew = { timestamp: new Date(now).toISOString(), status: "success", workspacePath: "/project-c" };
    const lines = [
      validOld,
      { timestamp: "not-a-date", status: "error", workspacePath: "/bad" },
      { status: "error", workspacePath: "/missing" },
      { timestamp: 1e20, status: "error", workspacePath: "/range" },
      validNew,
      validMid,
    ];
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), lines.map((line) => JSON.stringify(line)).join("\n"));
    const result = status(now);
    expect(result.events.map((event) => event.workspacePath)).toEqual(["/project-c", "/project-b", "/project-a"]);
    expect(result.warnings.some((warning) => warning.includes("3") && warning.includes("时间戳"))).toBe(true);
  });

  it("skips unusable historical state entries while preserving valid state and deduplication", () => {
    const current = { timestamp: new Date(now).toISOString(), status: "success", targetSessionId: "current", workspacePath: "/current" };
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), JSON.stringify(current));
    write("mirror-state.json", {
      sourceSyncMap: {
        valid: { targetAgent: "codex", targetSessionId: "valid-target", turnCount: 2, updatedAt: now - 10000 },
        duplicate: { targetAgent: "codex", targetSessionId: "current", turnCount: 1, updatedAt: now - 5000 },
        missing: { targetAgent: "codex", targetSessionId: "missing-target", turnCount: 1 },
        invalid: { targetAgent: "codex", targetSessionId: "invalid-target", turnCount: 1, updatedAt: "not-a-timestamp" },
        outOfRange: { targetAgent: "codex", targetSessionId: "range-target", turnCount: 1, updatedAt: 1e20 },
      },
    });
    const result = status(now);
    expect(result.events.map((event) => event.status)).toEqual(["success", "historical"]);
    expect(result.events[1].targetSessionId).toBe("valid-target");
    expect(result.events[1].timestamp).toBe(new Date(now - 10000).toISOString());
    expect(result.warnings.some((warning) => warning.includes("3") && warning.includes("时间戳"))).toBe(true);
  });

  it("preserves ordering and the 60-event display limit alongside invalid timestamps", () => {
    const lines: unknown[] = Array.from({ length: 65 }, (_, index) => ({
      timestamp: new Date(now + index * 1000).toISOString(),
      status: "success",
      workspacePath: `/project-${index}`,
    }));
    lines.push({ timestamp: "broken", status: "error", workspacePath: "/broken" });
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), lines.map((line) => JSON.stringify(line)).join("\n"));
    const result = status(now);
    expect(result.events).toHaveLength(60);
    expect(result.events[0].workspacePath).toBe("/project-64");
    expect(result.events[59].workspacePath).toBe("/project-5");
    expect(result.warnings.some((warning) => warning.includes("1") && warning.includes("时间戳"))).toBe(true);
  });

  it("normalizes numeric event timestamps for display and lastMirrorAt", () => {
    const numericTime = now - 1000;
    const lines = [
      { timestamp: numericTime, status: "success", workspacePath: "/numeric" },
      { timestamp: new Date(now - 3000).toISOString(), status: "error", workspacePath: "/older" },
    ];
    fs.writeFileSync(path.join(home, "mirror-events.jsonl"), lines.map((line) => JSON.stringify(line)).join("\n"));
    const result = status(now);
    expect(result.events[0].timestamp).toBe(new Date(numericTime).toISOString());
    expect(typeof result.events[0].timestamp).toBe("string");
    expect(result.lastMirrorAt).toBe(new Date(numericTime).toISOString());
  });

  it("serves the UI and truthful health through read-only HTTP routes", async () => {
    const server = await startDashboard({ port: 0 });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("TCP address required");
    const url = `http://127.0.0.1:${address.port}`;
    try {
      const page = await fetch(url);
      expect(page.status).toBe(200);
      expect(await page.text()).toContain("运行概览");
      const health = await fetch(url + "/healthz");
      expect(health.status).toBe(503);
      expect((await health.json() as { state: string }).state).toBe("stopped");
      expect((await fetch(url + "/api/status", { method: "POST" })).status).toBe(405);
      const foreignHostStatus = await new Promise<number | undefined>((resolve, reject) => {
        http.get(url + "/api/status", { headers: { Host: "external.example" } }, (response) => {
          response.resume();
          response.on("end", () => resolve(response.statusCode));
        }).on("error", reject);
      });
      expect(foreignHostStatus).toBe(403);
      expect((await fetch(url + "/api/status", { headers: { "sec-fetch-site": "cross-site" } })).status).toBe(403);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
  });
});
