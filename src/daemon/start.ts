import { daemonPid, HEALTH_FILE, LOG_FILE, startDaemonDetached, stopDaemon } from "./daemon.js";
import { installServices, serviceInstalled } from "./service.js";
import { readJson } from "../core/jsonl.js";

const POLL_INTERVAL_MS = 100;
const SHUTDOWN_POLLS = 30;
const HEALTH_POLLS = 100;
const HEARTBEAT_FRESH_MS = 5000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface StartedDaemon {
  pid: number;
  serviceManaged: boolean;
}

/**
 * Start the daemon, replacing an existing non-service process.
 *
 * The replacement is only spawned after the old process has exited, so a
 * shutdown that times out leaves the existing daemon in place instead of
 * creating a duplicate. macOS services are reinstalled through launchd.
 */
export async function startDaemon(entry: string): Promise<StartedDaemon> {
  const existingPid = daemonPid();
  if (existingPid && !serviceInstalled()) {
    stopDaemon();
    for (let i = 0; i < SHUTDOWN_POLLS && daemonPid(); i++) await sleep(POLL_INTERVAL_MS);
    if (daemonPid()) throw new Error("旧后台进程仍在退出，请稍后重试");
  }
  if (process.platform === "darwin") await installServices(entry);
  else startDaemonDetached(entry);
  for (let i = 0; i < HEALTH_POLLS; i++) {
    await sleep(POLL_INTERVAL_MS);
    const health = readJson<{ pid?: number; heartbeatAt?: string }>(HEALTH_FILE, {});
    if (
      typeof health.pid === "number" &&
      daemonPid() === health.pid &&
      Date.now() - Date.parse(health.heartbeatAt ?? "") < HEARTBEAT_FRESH_MS
    ) {
      return { pid: health.pid, serviceManaged: process.platform === "darwin" };
    }
  }
  throw new Error(`启动后未收到健康心跳，请查看 ${LOG_FILE}`);
}
