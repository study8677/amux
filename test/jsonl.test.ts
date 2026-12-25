import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { appendLines, parseJsonLine, readAppended, readTailLines } from "../src/core/jsonl.js";
import { ProjectStore } from "../src/core/store.js";

it.each([undefined, 7])("only counts newline-terminated records with chunk size %s", (chunk) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amux-jsonl-"));
  const file = path.join(dir, "events.jsonl");
  const [first, second, third] = ["first", "second 😀", "third"].map((id) =>
    JSON.stringify({ id }),
  );

  try {
    appendLines(file, [first, second]);
    fs.appendFileSync(file, third.slice(0, 6));
    expect(readTailLines(file, 2, chunk)).toEqual([first, second]);

    // Parsing as JSON is insufficient to tell whether the writer finished the line.
    fs.appendFileSync(file, third.slice(6));
    expect(readTailLines(file, 2, chunk)).toEqual([first, second]);

    fs.appendFileSync(file, "\n");
    expect(readTailLines(file, 2, chunk)).toEqual([second, third]);

    fs.writeFileSync(file, third);
    expect(readTailLines(file, 2, chunk)).toEqual([]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it("preserves newly appended records when existing JSONL lacks a trailing newline", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amux-jsonl-boundary-"));
  const recA = JSON.stringify({ id: "a" });
  const recB = JSON.stringify({ id: "b" });
  const recC = JSON.stringify({ id: "c" });

  try {
    // 1. Complete but unterminated record B between A and newly appended C
    const unterminated = path.join(dir, "unterminated.jsonl");
    fs.writeFileSync(unterminated, `${recA}\n${recB}`);
    appendLines(unterminated, [recC]);
    expect(readTailLines(unterminated, 10).map((l) => parseJsonLine<{ id: string }>(l))).toEqual([
      { id: "a" },
      { id: "b" },
      { id: "c" },
    ]);
    expect(readAppended(unterminated, 0).lines).toEqual([recA, recB, recC]);

    // 2. Partial/corrupt tail between A and newly appended C does not swallow C
    const partial = path.join(dir, "partial.jsonl");
    fs.writeFileSync(partial, `${recA}\n{"id":"b","trunc`);
    appendLines(partial, [recC]);
    const recovered = readTailLines(partial, 10)
      .map((l) => parseJsonLine<{ id: string }>(l))
      .filter((x): x is { id: string } => x !== null);
    expect(recovered).toEqual([{ id: "a" }, { id: "c" }]);

    // 3. Normal newline-terminated file appends cleanly without blank lines
    const normal = path.join(dir, "normal.jsonl");
    fs.writeFileSync(normal, `${recA}\n`);
    appendLines(normal, [recC]);
    expect(fs.readFileSync(normal, "utf8")).toBe(`${recA}\n${recC}\n`);
    expect(readTailLines(normal, 10)).toEqual([recA, recC]);

    // 4. Empty existing file writes cleanly with no leading newline
    const empty = path.join(dir, "empty.jsonl");
    fs.writeFileSync(empty, "");
    appendLines(empty, [recC]);
    expect(fs.readFileSync(empty, "utf8")).toBe(`${recC}\n`);
    expect(readTailLines(empty, 10)).toEqual([recC]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

it("surfaces non-ENOENT tail read errors without modifying existing data or reporting appended", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amux-jsonl-readerr-"));
  const file = path.join(dir, "events.jsonl");
  const recA = JSON.stringify({ id: "a" });
  const recB = JSON.stringify({ id: "b" });

  try {
    fs.writeFileSync(file, `${recA}\n${recB}`);
    const eacces = Object.assign(new Error("permission denied"), { code: "EACCES" });
    const openSpy = vi.spyOn(fs, "openSync").mockImplementationOnce(() => {
      throw eacces;
    });
    try {
      expect(() => appendLines(file, [JSON.stringify({ id: "c" })])).toThrow("permission denied");
    } finally {
      openSpy.mockRestore();
    }
    expect(fs.readFileSync(file, "utf8")).toBe(`${recA}\n${recB}`);

    // Verify ProjectStore.appendEvents also surfaces the error rather than reporting appended
    const store = new ProjectStore(dir);
    fs.mkdirSync(store.dir, { recursive: true });
    fs.writeFileSync(store.historyFile, `${recA}\n${recB}`);
    const realOpenSync = fs.openSync.bind(fs);
    const storeSpy = vi.spyOn(fs, "openSync").mockImplementation((target, flags, mode) => {
      if (target === store.historyFile && flags === "r") throw eacces;
      return realOpenSync(target, flags, mode);
    });
    try {
      expect(() =>
        store.appendEvents([
          {
            id: "c",
            ts: "2026-12-25T00:00:00.000Z",
            agent: "codex",
            kind: "msg",
            role: "user",
            text: "hello",
            project: dir,
          } as any,
        ]),
      ).toThrow("permission denied");
    } finally {
      storeSpy.mockRestore();
    }
    expect(fs.readFileSync(store.historyFile, "utf8")).toBe(`${recA}\n${recB}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
