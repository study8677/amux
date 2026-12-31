import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  daemonPid: vi.fn(),
  startDaemonDetached: vi.fn(),
  stopDaemon: vi.fn(),
  installServices: vi.fn(),
  serviceInstalled: vi.fn(),
  healthFile: "",
  logFile: "",
}));

vi.mock("../src/daemon/daemon.js", () => ({
  daemonPid: mocks.daemonPid,
  startDaemonDetached: mocks.startDaemonDetached,
  stopDaemon: mocks.stopDaemon,
  get HEALTH_FILE() {
    return mocks.healthFile;
  },
  get LOG_FILE() {
    return mocks.logFile;
  },
}));
vi.mock("../src/daemon/service.js", () => ({
  installServices: mocks.installServices,
  serviceInstalled: mocks.serviceInstalled,
}));

let home: string;
let runningPid: number | null;
let platformDescriptor: PropertyDescriptor;

function setPlatform(platform: NodeJS.Platform) {
  Object.defineProperty(process, "platform", { value: platform, configurable: true });
}

function writeHealth(pid: number, heartbeatAt = Date.now()) {
  fs.writeFileSync(mocks.healthFile, JSON.stringify({ pid, heartbeatAt: new Date(heartbeatAt).toISOString() }));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T10:00:00Z"));
  home = fs.mkdtempSync(path.join(os.tmpdir(), "amux-daemon-start-"));
  mocks.healthFile = path.join(home, "daemon-health.json");
  mocks.logFile = path.join(home, "daemon.log");
  runningPid = null;
  mocks.daemonPid.mockReset().mockImplementation(() => runningPid);
  mocks.startDaemonDetached.mockReset();
  mocks.stopDaemon.mockReset();
  mocks.installServices.mockReset().mockResolvedValue(undefined);
  mocks.serviceInstalled.mockReset().mockReturnValue(false);
  platformDescriptor = Object.getOwnPropertyDescriptor(process, "platform")!;
  setPlatform("linux");
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(process, "platform", platformDescriptor);
  fs.rmSync(home, { recursive: true, force: true });
});

describe("daemon start lifecycle", () => {
  it("starts one detached daemon on a fresh non-macOS start", async () => {
    mocks.startDaemonDetached.mockImplementation(() => {
      runningPid = 2222;
      writeHealth(2222);
      return 2222;
    });
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    expect(mocks.startDaemonDetached).toHaveBeenCalledWith("/opt/amux/dist/cli.js");
    await vi.advanceTimersByTimeAsync(100);
    await expect(starting).resolves.toEqual({ pid: 2222, serviceManaged: false });
    expect(mocks.stopDaemon).not.toHaveBeenCalled();
    expect(mocks.installServices).not.toHaveBeenCalled();
    expect(mocks.startDaemonDetached).toHaveBeenCalledTimes(1);
    expect(runningPid).toBe(2222);
    expect(JSON.parse(fs.readFileSync(mocks.healthFile, "utf8")).pid).toBe(2222);
  });

  it("restores one healthy daemon when a repeated non-macOS start stops the old process", async () => {
    runningPid = 1111;
    writeHealth(1111);
    mocks.stopDaemon.mockImplementation(() => {
      setTimeout(() => {
        runningPid = null;
        fs.rmSync(mocks.healthFile, { force: true });
      }, 150);
      return true;
    });
    mocks.startDaemonDetached.mockImplementation(() => {
      runningPid = 2222;
      writeHealth(2222);
      return 2222;
    });
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    expect(mocks.stopDaemon).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(starting).resolves.toEqual({ pid: 2222, serviceManaged: false });
    expect(mocks.stopDaemon).toHaveBeenCalledTimes(1);
    expect(mocks.startDaemonDetached).toHaveBeenCalledTimes(1);
    expect(mocks.startDaemonDetached).toHaveBeenCalledWith("/opt/amux/dist/cli.js");
    expect(mocks.installServices).not.toHaveBeenCalled();
    expect(runningPid).toBe(2222);
    expect(JSON.parse(fs.readFileSync(mocks.healthFile, "utf8")).pid).toBe(2222);
  });

  it("keeps the existing daemon and starts no duplicate when shutdown times out", async () => {
    runningPid = 1111;
    writeHealth(1111);
    mocks.stopDaemon.mockReturnValue(true);
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    const rejection = expect(starting).rejects.toThrow("旧后台进程仍在退出，请稍后重试");
    await vi.advanceTimersByTimeAsync(3000);
    await rejection;
    expect(mocks.stopDaemon).toHaveBeenCalledTimes(1);
    expect(mocks.startDaemonDetached).not.toHaveBeenCalled();
    expect(mocks.installServices).not.toHaveBeenCalled();
    expect(runningPid).toBe(1111);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reinstalls the macOS service instead of stopping a service-managed daemon", async () => {
    setPlatform("darwin");
    runningPid = 1111;
    writeHealth(1111);
    mocks.serviceInstalled.mockReturnValue(true);
    mocks.installServices.mockImplementation(async () => {
      runningPid = 3333;
      writeHealth(3333);
    });
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    await vi.advanceTimersByTimeAsync(100);
    await expect(starting).resolves.toEqual({ pid: 3333, serviceManaged: true });
    expect(mocks.serviceInstalled).toHaveBeenCalled();
    expect(mocks.installServices).toHaveBeenCalledWith("/opt/amux/dist/cli.js");
    expect(mocks.stopDaemon).not.toHaveBeenCalled();
    expect(mocks.startDaemonDetached).not.toHaveBeenCalled();
  });

  it("stops an unmanaged daemon and installs macOS services when none are installed", async () => {
    setPlatform("darwin");
    runningPid = 1111;
    writeHealth(1111);
    mocks.serviceInstalled.mockReturnValue(false);
    mocks.stopDaemon.mockImplementation(() => {
      setTimeout(() => {
        runningPid = null;
      }, 100);
      return true;
    });
    mocks.installServices.mockImplementation(async () => {
      runningPid = 4444;
      writeHealth(4444);
    });
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    expect(mocks.stopDaemon).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    await expect(starting).resolves.toEqual({ pid: 4444, serviceManaged: true });
    expect(mocks.installServices).toHaveBeenCalledWith("/opt/amux/dist/cli.js");
    expect(mocks.startDaemonDetached).not.toHaveBeenCalled();
  });

  it("reports healthy only when the fresh heartbeat belongs to the running daemon", async () => {
    mocks.startDaemonDetached.mockImplementation(() => {
      runningPid = 2222;
      return 2222;
    });
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    writeHealth(2222, Date.now() - 6000);
    await vi.advanceTimersByTimeAsync(100);
    writeHealth(9999);
    await vi.advanceTimersByTimeAsync(100);
    writeHealth(2222);
    await vi.advanceTimersByTimeAsync(100);
    await expect(starting).resolves.toEqual({ pid: 2222, serviceManaged: false });
  });

  it("fails without starting another daemon when no healthy heartbeat arrives", async () => {
    mocks.startDaemonDetached.mockImplementation(() => {
      runningPid = 2222;
      writeHealth(2222, Date.now() - 6000);
      return 2222;
    });
    const { startDaemon } = await import("../src/daemon/start.js");
    const starting = startDaemon("/opt/amux/dist/cli.js");
    const rejection = expect(starting).rejects.toThrow("启动后未收到健康心跳");
    await vi.advanceTimersByTimeAsync(10000);
    await rejection;
    expect(mocks.startDaemonDetached).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
