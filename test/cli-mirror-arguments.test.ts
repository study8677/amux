import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveWorkspace: vi.fn(() => '/mock/workspace'),
  listContextProjects: vi.fn(async () => [{ name: 'mock', roots: ['/mock/workspace'] }]),
  reconcileMirrorDuplicates: vi.fn(async () => ({ antigravityDeleted: 0, codexArchived: 0 })),
  mirrorLatestSession: vi.fn(async () => ({
    sourceSessionId: 'source-session',
    targetAgent: 'antigravity',
    targetSessionId: 'target-session',
    title: 'mock session',
    turnCount: 1,
    skipped: false,
  })),
}));

vi.mock('../src/core/paths.js', async (importOriginal) => ({
  ...(await importOriginal()),
  resolveWorkspace: mocks.resolveWorkspace,
}));
vi.mock('../src/core/engine.js', () => ({ listContextProjects: mocks.listContextProjects }));
vi.mock('../src/mirror/index.js', () => ({
  mirrorLatestSession: mocks.mirrorLatestSession,
  reconcileMirrorDuplicates: mocks.reconcileMirrorDuplicates,
}));

const originalArgv = process.argv;
const originalExitCode = process.exitCode;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.exitCode = undefined;
});

afterEach(() => {
  process.argv = originalArgv;
  process.exitCode = originalExitCode;
  vi.restoreAllMocks();
});

async function runMirror(args: string[]) {
  process.argv = ['node', 'amux', 'mirror', ...args];
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  await import('../src/cli.js');
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  return { error, log };
}

it.each([
  ['single-workspace scope', []],
  ['all-projects scope', ['--all']],
] as const)('rejects equal explicit directions before preparation in the %s', async (_scope, args) => {
  const { error } = await runMirror([...args, '--from', 'codex', '--to', 'codex']);

  expect(process.exitCode).toBe(1);
  expect(error).toHaveBeenCalledWith(expect.stringContaining('不能相同'));
  expect(mocks.resolveWorkspace).not.toHaveBeenCalled();
  expect(mocks.reconcileMirrorDuplicates).not.toHaveBeenCalled();
  expect(mocks.listContextProjects).not.toHaveBeenCalled();
  expect(mocks.mirrorLatestSession).not.toHaveBeenCalled();
});

it.each([
  ['automatic selection', [], undefined, undefined ],
  ['one source argument', ['--from', 'codex'], 'codex', undefined],
  ['one target argument', ['--to', 'antigravity'], undefined, 'antigravity'],
  ['distinct explicit directions', ['--from', 'codex', '--to', 'antigravity'], 'codex', 'antigravity'],
] as const)('preserves %s in the single-workspace scope', async (_case, args, source, target) => {
  await runMirror([...args]);

  expect(process.exitCode).toBeUndefined();
  expect(mocks.mirrorLatestSession).toHaveBeenCalledOnce();
  expect(mocks.mirrorLatestSession).toHaveBeenCalledWith({
    workspacePath: '/mock/workspace',
    source,
    target,
  });
});

it('preserves distinct explicit directions in the all-projects scope', async () => {
  await runMirror(['--all', '--from', 'codex', '--to', 'antigravity']);

  expect(process.exitCode).toBeUndefined();
  expect(mocks.reconcileMirrorDuplicates).toHaveBeenCalledOnce();
  expect(mocks.listContextProjects).toHaveBeenCalledOnce();
  expect(mocks.mirrorLatestSession).toHaveBeenCalledOnce();
  expect(mocks.mirrorLatestSession).toHaveBeenCalledWith({
    workspacePath: '/mock/workspace',
    source: 'codex',
    target: 'antigravity',
  });
});
