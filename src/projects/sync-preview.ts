import pc from "picocolors";
import type { Action, Plan } from "./reconcile.js";

export function describeSyncPlan(plan: Plan, dryRun: boolean, describeAction: (action: Action) => string): string[] {
  const lines = [pc.bold(`项目对齐计划 · 共 ${plan.actions.length} 项变更`) + (dryRun ? pc.dim(" (预览)") : "")];
  for (const a of plan.actions) lines.push(`  ${describeAction(a)}`);
  if (plan.heldDeletes.length) {
    lines.push(pc.red(`\n安全保护：以下 ${plan.heldDeletes.length} 个删除操作超过单次阈值，已被暂停：`));
    for (const a of plan.heldDeletes) lines.push(`  ${describeAction(a)}`);
    lines.push(pc.yellow("请手动确认无误后执行 `amux projects sync --yes --force-delete` 强制放行。"));
  }
  if (dryRun && plan.skipped.length) {
    lines.push(pc.yellow(`\n跳过的项目（${plan.skipped.length}）：`));
    for (const item of plan.skipped) lines.push(`  ${item.name}  ${pc.dim(item.reason)}`);
  }
  return lines;
}
