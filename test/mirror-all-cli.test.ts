import { afterEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ mirror: vi.fn(), projects: vi.fn() }));
vi.mock('../src/core/engine.js', () => ({ listContextProjects: mock.projects }));
vi.mock('../src/mirror/index.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/mirror/index.js')>();
  return { isBenignEmptyMirrorError: original.isBenignEmptyMirrorError, mirrorLatestSession: mock.mirror, reconcileMirrorDuplicates: vi.fn().mockResolvedValue({ antigravityDeleted: 0, codexArchived: 0 }) };
});

const originalArgv = process.argv;
afterEach(() => { process.argv = originalArgv; process.exitCode = 0; vi.restoreAllMocks(); vi.resetModules(); });

it.each([
  ['successful', [{ skipped: false, sourceSessionId: 'a', title: 'a', turnCount: 1 }], '新增/更新 1，跳过 0，失败 0', 0],
  ['skipped', [{ skipped: true, sourceSessionId: 'a' }], '新增/更新 0，跳过 1，失败 0', 0],
  ['empty session', [Object.assign(new Error('empty'), { code: 'AMUX_EMPTY_SESSION' })], '新增/更新 0，跳过 1，失败 0', 0],
  ['duplicate', [{ skipped: false, sourceSessionId: 'a', title: 'a', turnCount: 1 }, { skipped: false, sourceSessionId: 'a', title: 'a', turnCount: 1 }], '新增/更新 1，跳过 1，失败 0', 0],
  ['mixed', [{ skipped: false, sourceSessionId: 'a', title: 'a', turnCount: 1 }, new Error('broken')], '新增/更新 1，跳过 0，失败 1', 0],
  ['failed', [new Error('broken')], '新增/更新 0，跳过 0，失败 1', 0],
])('reports %s batch results', async (_name, outcomes, summary, exitCode) => {
  const logs: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...a) => { logs.push(a.join(' ')); });
  vi.spyOn(console, 'error').mockImplementation((...a) => { logs.push(a.join(' ')); });
  mock.projects.mockResolvedValue(outcomes.map((_, i) => ({ name: `project-${i}`, roots: [`/synthetic/${i}`] })));
  mock.mirror.mockReset();
  for (const result of outcomes) result instanceof Error ? mock.mirror.mockRejectedValueOnce(result) : mock.mirror.mockResolvedValueOnce(result);
  process.argv = ['node', 'amux', 'mirror', '--all'];
  await import('../src/cli.js');
  await vi.waitFor(() => expect(logs.join('\n')).toContain(summary));
  expect(process.exitCode || 0).toBe(exitCode);
  expect(logs.join('\n')).not.toContain('/synthetic/');
});
