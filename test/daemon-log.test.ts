import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const entries = Array.from({ length: 100 }, (_, i) => `fixture ${i + 1}`);
let home: string;

function invoke(...args: string[]) {
  return spawnSync(process.execPath, ["--import", "tsx", cli, "daemon", "log", ...args], {
    encoding: "utf8",
    timeout: 15_000,
    env: { ...process.env, AMUX_HOME: home, CODEX_HOME: path.join(home, "codex"), HOME: home, USERPROFILE: home },
  });
}

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "amux-daemon-log-"));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

describe("daemon log", () => {
  it.each(["-1", "0", "2oops", "1.5", "9007199254740992"])("rejects %s before reading the log", (value) => {
    fs.mkdirSync(path.join(home, "daemon.log"));
    const result = invoke(`--lines=${value}`);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("正安全整数");
    expect(result.stdout).toBe("");
  }, 20_000);

  it.each([[undefined, 30], ["1", 1], ["30", 30], ["200", 100]] as const)(
    "shows the last entries for %s", (value, count) => {
      fs.writeFileSync(path.join(home, "daemon.log"), entries.join("\n"));
      const result = value === undefined ? invoke() : invoke("--lines", value);
      expect(result.status).toBe(0);
      expect(result.stdout.trim().split(/\r?\n/)).toEqual(entries.slice(-count));
    },
    20_000,
  );

  it("preserves the message for a missing log", () => {
    const result = invoke("--lines", "1");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("暂无日志");
  }, 20_000);
});
