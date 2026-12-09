/**
 * 本插件所有 LLM 调用的调用身份，以及「没有正文」时的原因解析。
 */

/**
 * 调用身份：适配器据此生成服务商需要的载体（opencode-go 会翻成 `x-opencode-session`
 * 请求头，缺这个头该路由回 400）。值只需稳定，不要求是真实会话 id。
 */
export const PET_CALL_IDENTITY = 'dsh-pet';

/**
 * 没有正文时，按流终止原因给出要展示的原因。
 * @param finish - `BlockAssembler.finish`（dsh-llm 把适配器抛错折进终止块，不在流里抛出）
 * @returns 上层拼在「对话失败：」之后的文案
 */
export function noTextReason(finish: unknown): string {
  const { kind, failure } = (finish ?? {}) as { kind?: unknown; failure?: unknown };
  if (kind === 'aborted') return 'Generation cancelled';
  if (kind === 'max-tokens') return 'Output hit the limit before any text was produced';
  if (kind !== 'error') return 'Model returned no text';
  const { message, code } = (failure ?? {}) as { message?: unknown; code?: unknown };
  if (typeof message === 'string' && message.trim() !== '') return message;
  if (typeof code === 'string' && code.trim() !== '') return code;
  return 'No failure reason given';
}
