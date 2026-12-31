/**
 * Headline for the `projects sync --yes` result.
 *
 * Kept apart from cli.ts so the wording for each outcome (nothing to apply,
 * all applied, some failed, all failed) can be tested with mocked results
 * instead of a real sync. The held-delete notice is printed by the caller
 * before this, so a held-only run still says no changes were applied here.
 */
export interface SyncSummary {
  tone: "success" | "failure" | "info";
  text: string;
}

export function syncResultSummary(
  applied: readonly { ok: boolean }[],
  registryLabel: string,
): SyncSummary {
  const failures = applied.filter((x) => !x.ok).length;
  const successes = applied.length - failures;
  if (applied.length === 0) {
    return {
      tone: "info",
      text: `✔ 没有需要应用的项目变更，统一注册表已写入 ${registryLabel}`,
    };
  }
  if (failures === 0) {
    return {
      tone: "success",
      text: `✔ 已成功应用 ${successes} 项变更，统一注册表已写入 ${registryLabel}`,
    };
  }
  if (successes === 0) {
    return {
      tone: "failure",
      text: `✖ ${failures} 项变更全部执行失败（已保留注册表状态等待重试）：`,
    };
  }
  return {
    tone: "failure",
    text: `✖ 有 ${failures} 项变更执行失败，${successes} 项已成功应用（已保留注册表状态等待重试）：`,
  };
}
