import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { appendLines, readTailLines } from "../src/core/jsonl.js";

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
