import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("daemon log", () => {
  let home: string;
  const log = (...args: string[]) =>
    spawnSync(process.execPath, ["--import", "tsx", "src/cli.ts", "daemon", "log", ...args], {
      encoding: "utf8",
      env: { ...process.env, AMUX_HOME: home, NO_COLOR: "1" },
    });

  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), "amux-log-"));
  });

  afterEach(() => {
    fs.rmSync(home, { recursive: true, force: true });
  });

  it.each(["-1", "0", "2oops", "1.5", "1e2", "9007199254740992"])(
    "rejects %s even when the log is missing",
    (value) => {
      const result = log("--lines", value);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("--lines");
      expect(result.stdout).toBe("");
    },
  );

  it("keeps the missing-log message for a valid count", () => {
    const result = log("-n", "1");
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe("暂无日志");
  });

  it("prints the last 30 entries by default or as many as requested and available", () => {
    const entries = Array.from({ length: 35 }, (_, i) => `entry ${i + 1}`);
    fs.writeFileSync(path.join(home, "daemon.log"), entries.join("\n") + "\n");
    expect(log().stdout).toBe(entries.slice(-30).join("\n") + "\n");
    expect(log("-n", "2").stdout).toBe("entry 34\nentry 35\n");
    expect(log("--lines", "9007199254740991").stdout).toBe(entries.join("\n") + "\n");
  });
});
