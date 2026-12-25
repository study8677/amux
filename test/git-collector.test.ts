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
  it.each(["index", "worktree"])("handles %s renames without consuming the next entry", (kind) => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "amux-git-"));
    const git = (args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
    git(["init", "-q"]);
    git(["config", "user.name", "Test"]);
    git(["config", "user.email", "test@example.invalid"]);
    git(["config", "status.renames", "true"]);
    git(["config", "core.quotePath", "true"]);
    fs.writeFileSync(path.join(root, "original.txt"), "notes\n");
    git(["add", "original.txt"]);
    git(["commit", "-qm", "initial"]);

    if (kind === "index") {
      git(["mv", "original.txt", "新 notes.txt"]);
    } else {
      fs.renameSync(path.join(root, "original.txt"), path.join(root, "新 notes.txt"));
      git(["add", "-N", "新 notes.txt"]);
    }
    fs.writeFileSync(path.join(root, "z-following.txt"), "next\n");

    const status = git(["status", "--porcelain=v1", "-z", "--untracked-files=normal"]);
    const prefix = kind === "index" ? "R " : " R";
    expect(status.split("\0")).toContain(`${prefix} 新 notes.txt`);
    expect(gitSnapshot(root)?.dirty).toEqual(["新 notes.txt", "z-following.txt"]);
  });
});
