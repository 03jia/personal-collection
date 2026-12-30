import type { Failure } from "@/features/collection/action-guard";

// 连接中断时服务端可能已经写入，不能向用户承诺保存失败或自动重发。
export function actionFailure(): Failure {
  return { ok: false, code: "UNKNOWN", message: "暂时无法确认操作结果，请检查网络并核对后重试" };
}
