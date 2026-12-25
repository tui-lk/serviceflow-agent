import type { ApiErrorBody } from '../types/api.ts';
import { createHttpApiError, ServiceFlowApiError } from './errors.ts';

export const DEFAULT_TIMEOUT_MS = 120_000;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  token: string;
  body?: unknown;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/**
 * 统一通过相对路径 /api/... 发起请求，开发阶段由 Vite dev proxy 转发至后端，
 * 避免无 CORS 时的浏览器跨域限制。
 */
export async function apiRequest<T>(path: string, options: RequestOptions): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const controller = new AbortController();
  let timedOut = false;
  let externalAborted = false;

  const onExternalAbort = () => {
    externalAborted = true;
    controller.abort();
  };

  if (options.signal) {
    if (options.signal.aborted) {
      throw new ServiceFlowApiError({
        status: 0,
        code: 'ABORTED',
        message: '请求已取消',
        kind: 'ABORTED',
        method,
      });
    }
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let bodyPayload: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    bodyPayload = JSON.stringify(options.body);
  }

  try {
    const response = await fetch(path, {
      method,
      headers,
      body: bodyPayload,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed: unknown = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      throw createHttpApiError(
        method,
        response.status,
        (parsed && typeof parsed === 'object' ? (parsed as ApiErrorBody) : null),
        rawText || undefined,
      );
    }

    return parsed as T;
  } catch (err) {
    if (err instanceof ServiceFlowApiError) {
      throw err;
    }
    if (externalAborted) {
      throw new ServiceFlowApiError({
        status: 0,
        code: 'ABORTED',
        message: '请求已取消',
        kind: 'ABORTED',
        method,
      });
    }
    if (timedOut) {
      throw new ServiceFlowApiError({
        status: 0,
        code: 'TIMEOUT',
        message: `请求超过 ${Math.round(timeoutMs / 1000)} 秒未响应`,
        kind: 'TIMEOUT',
        method,
      });
    }
    throw new ServiceFlowApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: err instanceof Error ? err.message : '网络连接失败',
      kind: 'NETWORK',
      method,
    });
  } finally {
    window.clearTimeout(timer);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof ServiceFlowApiError && error.kind === 'ABORTED';
}
