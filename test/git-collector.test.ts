import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gitSnapshot } from "../src/collectors/git.js";

let root = "";

afterEach(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true });
  root = "";
});

describe("gitSnapshot dirty paths", () => {
  it("preserves non-ASCII and spaced filenames with core.quotePath enabled", () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "amux-git-"));
    const git = (args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    git(["init", "-q"]);
    git(["config", "core.quotePath", "true"]);
    fs.writeFileSync(path.join(root, "笔记.txt"), "notes\n");
    fs.writeFileSync(path.join(root, "my notes.txt"), "notes\n");
    fs.writeFileSync(path.join(root, "english.txt"), "notes\n");
    fs.mkdirSync(path.join(root, ".amux"));
    fs.writeFileSync(path.join(root, ".amux", "state.json"), "{}\n");

    const dirty = gitSnapshot(root)?.dirty ?? [];
    expect(dirty).toContain("笔记.txt");
    expect(dirty).toContain("my notes.txt");
    expect(dirty).toContain("english.txt");
    expect(dirty.some((f) => f.startsWith(".amux"))).toBe(false);
  });
});
