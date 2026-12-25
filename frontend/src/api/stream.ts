import type { AgentProgressEvent, ApiErrorBody, ChatReply } from '../types/api.ts';
import { createHttpApiError, ServiceFlowApiError } from './errors.ts';

function abortedError(): ServiceFlowApiError {
  return new ServiceFlowApiError({
    status: 0,
    code: 'ABORTED',
    message: '请求已取消',
    kind: 'ABORTED',
    method: 'POST',
  });
}

/**
 * POST /api/conversations/{id}/messages/stream (Server-Sent Events over fetch).
 * EventSource cannot send an Authorization header, so this reads the fetch body stream directly.
 *
 * Events: status (AgentProgressEvent)* -> done (ChatReply) | error (SseError).
 */
export async function streamConversationMessage(
  token: string,
  conversationId: string,
  content: string,
  onProgress: (event: AgentProgressEvent) => void,
  signal?: AbortSignal,
): Promise<ChatReply> {
  let response: Response;
  try {
    response = await fetch(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages/stream`,
      {
        method: 'POST',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json; charset=utf-8',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ content }),
        signal,
      },
    );
  } catch (err) {
    if (signal?.aborted) throw abortedError();
    throw new ServiceFlowApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : '网络连接失败',
      kind: 'NETWORK',
      method: 'POST',
    });
  }

  if (!response.ok) {
    const rawText = await response.text();
    let parsed: unknown = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }
    throw createHttpApiError(
      'POST',
      response.status,
      parsed && typeof parsed === 'object' ? (parsed as ApiErrorBody) : null,
      rawText || undefined,
    );
  }
  if (!response.body) {
    throw new ServiceFlowApiError({
      status: 0,
      code: 'STREAM_UNAVAILABLE',
      message: '浏览器不支持流式响应',
      kind: 'NETWORK',
      method: 'POST',
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalReply: ChatReply | null = null;

  const handleBlock = (block: string) => {
    let eventName = 'message';
    const dataLines: string[] = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/\r$/, '');
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
    }
    if (dataLines.length === 0) return;
    let payload: unknown;
    try {
      payload = JSON.parse(dataLines.join('\n'));
    } catch {
      return;
    }

    if (eventName === 'status') {
      onProgress(payload as AgentProgressEvent);
    } else if (eventName === 'done') {
      finalReply = payload as ChatReply;
    } else if (eventName === 'error') {
      const error = payload as { code?: string; message?: string; status?: number };
      throw new ServiceFlowApiError({
        status: error.status ?? 502,
        code: error.code ?? 'AGENT_EXECUTION_FAILED',
        message: error.message ?? 'Agent 执行失败',
        kind: 'HTTP',
        method: 'POST',
      });
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let separator = buffer.indexOf('\n\n');
      while (separator >= 0) {
        const block = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        handleBlock(block);
        separator = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleBlock(buffer);
  } catch (err) {
    if (err instanceof ServiceFlowApiError) throw err;
    if (signal?.aborted) throw abortedError();
    throw new ServiceFlowApiError({
      status: 0,
      code: 'STREAM_INTERRUPTED',
      message: err instanceof Error ? err.message : '流式连接中断',
      kind: 'NETWORK',
      method: 'POST',
    });
  } finally {
    reader.releaseLock();
  }

  if (!finalReply) {
    throw new ServiceFlowApiError({
      status: 0,
      code: 'STREAM_INCOMPLETE',
      message: '流式响应未收到完整结果，请先刷新状态确认是否已生效',
      kind: 'NETWORK',
      method: 'POST',
    });
  }
  return finalReply;
}
