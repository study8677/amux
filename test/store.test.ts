import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectStore } from "../src/core/store.js";
import type { NormalizedEvent } from "../src/core/types.js";

function makeEvent(overrides: Partial<NormalizedEvent> & { id: string }): NormalizedEvent {
  return {
    agent: "codex",
    sessionId: "sess-1",
    ts: "2026-12-25T00:00:00.000Z",
    kind: "user_message",
    text: `event-${overrides.id}`,
    ...overrides,
  };
}

describe("ProjectStore.appendEvents", () => {
  let rootDir = "";

  beforeEach(() => {
    rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "amux-store-test-"));
  });

  afterEach(() => {
    fs.rmSync(rootDir, { recursive: true, force: true });
  });

  it("deduplicates repeated event IDs within a single batch, keeping first occurrence and order", () => {
    const store = new ProjectStore(rootDir);
    const firstA = makeEvent({ id: "evt-a", agent: "manual", kind: "decision", text: "first A" });
    const eventB = makeEvent({ id: "evt-b", agent: "codex", text: "ordinary B" });
    const duplicateA = makeEvent({ id: "evt-a", agent: "manual", kind: "decision", text: "duplicate A" });

    const appended = store.appendEvents([firstA, eventB, duplicateA]);

    expect(appended).toEqual([firstA, eventB]);
    expect(store.tailEvents(10)).toEqual([firstA, eventB]);
    expect(store.manualEvents()).toEqual([firstA]);
  });

  it("preserves cross-batch deduplication across calls and freshly loaded stores", () => {
    const store = new ProjectStore(rootDir);
    const eventA = makeEvent({ id: "evt-a", agent: "manual", kind: "decision", text: "A" });
    const eventB = makeEvent({ id: "evt-b", agent: "codex", text: "B" });
    const eventC = makeEvent({ id: "evt-c", agent: "codex", text: "C" });

    expect(store.appendEvents([eventA, eventB, eventA])).toEqual([eventA, eventB]);
    expect(store.appendEvents([eventA, eventB])).toEqual([]);

    const reloaded = new ProjectStore(rootDir);
    expect(reloaded.appendEvents([eventB, eventC, eventC])).toEqual([eventC]);
    expect(reloaded.tailEvents(10)).toEqual([eventA, eventB, eventC]);
    expect(reloaded.manualEvents()).toEqual([eventA]);
  });

  it("appends normal unique batches unchanged and handles empty batches", () => {
    const store = new ProjectStore(rootDir);
    expect(store.appendEvents([])).toEqual([]);
    expect(store.exists()).toBe(false);

    const events = [
      makeEvent({ id: "evt-1", text: "one" }),
      makeEvent({ id: "evt-2", text: "two" }),
      makeEvent({ id: "evt-3", agent: "manual", kind: "pitfall", text: "three" }),
    ];
    expect(store.appendEvents(events)).toEqual(events);
    expect(store.tailEvents(10)).toEqual(events);
    expect(store.manualEvents()).toEqual([events[2]]);
  });

  it("leaves IDs eligible for retry after a failed append even with a warmed cache", () => {
    const store = new ProjectStore(rootDir);
    const warm = makeEvent({ id: "evt-warm", text: "warm" });
    expect(store.appendEvents([warm])).toEqual([warm]);

    const eventA = makeEvent({ id: "evt-a", agent: "manual", kind: "decision", text: "A" });
    const eventB = makeEvent({ id: "evt-b", text: "B" });
    const spy = vi.spyOn(fs, "appendFileSync").mockImplementationOnce(() => {
      throw new Error("disk full");
    });

    try {
      expect(() => store.appendEvents([eventA, eventB, eventA])).toThrow("disk full");
    } finally {
      spy.mockRestore();
    }

    expect(store.tailEvents(10)).toEqual([warm]);
    expect(store.appendEvents([eventA, eventB])).toEqual([eventA, eventB]);
    expect(store.tailEvents(10)).toEqual([warm, eventA, eventB]);
    expect(store.manualEvents()).toEqual([eventA]);
  });

  it("reconciles partial history writes from disk before retrying remaining IDs", () => {
    const store = new ProjectStore(rootDir);
    const eventA = makeEvent({ id: "evt-a", text: "A" });
    const eventB = makeEvent({ id: "evt-b", text: "B" });
    const realAppend = fs.appendFileSync.bind(fs);
    const spy = vi.spyOn(fs, "appendFileSync").mockImplementationOnce((file, data, options) => {
      if (String(file).endsWith("history.jsonl")) {
        const firstLine = String(data).split("\n")[0] + "\n";
        realAppend(file, firstLine, options);
      }
      throw new Error("partial write");
    });

    try {
      expect(() => store.appendEvents([eventA, eventB])).toThrow("partial write");
    } finally {
      spy.mockRestore();
    }

    expect(store.appendEvents([eventA, eventB])).toEqual([eventB]);
    expect(store.tailEvents(10)).toEqual([eventA, eventB]);
  });
});
