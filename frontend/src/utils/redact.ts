const SENSITIVE_KEY_PATTERN = /(token|authorization|api[_-]?key|secret|password|credential|cookie)/i;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SK_KEY_PATTERN = /\bsk-[A-Za-z0-9_-]{8,}\b/g;

export function redactText(input: string): string {
  return input
    .replace(BEARER_PATTERN, 'Bearer [REDACTED]')
    .replace(SK_KEY_PATTERN, 'sk-[REDACTED]');
}

function redactObject(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map(redactObject);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactObject(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * 格式化并脱敏 Trace 的参数或结果文本（纯文本输出，配合 React 文本节点安全渲染）。
 */
export function formatRedactedJsonOrText(raw: string | null | undefined, maxLength = 2400): string {
  if (!raw) return '（无内容）';
  let formatted = raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    formatted = JSON.stringify(redactObject(parsed), null, 2);
  } catch {
    formatted = redactText(raw);
  }
  if (formatted.length > maxLength) {
    return `${formatted.slice(0, maxLength)}\n…（已截断，共 ${formatted.length} 字符）`;
  }
  return formatted;
}
