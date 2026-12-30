import { Option, type Command } from "commander";

export function addMirrorScopeOptions(command: Command): Command {
  return command
    .option("-w, --workspace <path>", "工作区目录（默认自动定位当前项目根目录）")
    .addOption(new Option("-a, --all", "对本机所有项目执行一次性全量会话镜像").conflicts("workspace"));
}
