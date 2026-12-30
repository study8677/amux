import { Command } from "commander";
import { describe, expect, it, vi } from "vitest";
import { addMirrorScopeOptions } from "../src/mirror/options.js";

function setup() {
  const action = vi.fn();
  const program = new Command();
  const mirror = addMirrorScopeOptions(program.command("mirror"))
    .exitOverride()
    .configureOutput({ writeErr: () => {} })
    .action(action);
  return { program, mirror, action };
}

describe("mirror scope options", () => {
  it.each([
    ["--all", "--workspace", "fixture"],
    ["--workspace", "fixture", "--all"],
    ["-a", "-w", "fixture"],
    ["-w", "fixture", "-a"],
    ["-a", "--workspace", "fixture"],
    ["--workspace", "fixture", "-a"],
    ["--all", "-w", "fixture"],
    ["-w", "fixture", "--all"],
  ].map(args => [args]))("rejects conflicting scopes before dispatch: %j", async (args) => {
    const { program, action } = setup();
    await expect(program.parseAsync(["mirror", ...args], { from: "user" })).rejects.toMatchObject({
      code: "commander.conflictingOption",
      exitCode: 1,
      message: expect.stringMatching(/--all.*--workspace|--workspace.*--all/),
    });
    expect(action).not.toHaveBeenCalled();
  });

  it.each([
    { args: [], expected: {} },
    { args: ["--all"], expected: { all: true } },
    { args: ["-a"], expected: { all: true } },
    { args: ["--workspace", "fixture"], expected: { workspace: "fixture" } },
    { args: ["-w", "fixture"], expected: { workspace: "fixture" } },
  ])("preserves valid scope selection: $args", async ({ args, expected }) => {
    const { program, mirror, action } = setup();
    await program.parseAsync(["mirror", ...args], { from: "user" });
    expect(action).toHaveBeenCalledTimes(1);
    expect(mirror.opts()).toEqual(expected);
  });
});
