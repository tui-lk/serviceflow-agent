import { useEffect, useState } from 'react';
import { isAbortError } from '../api/client.ts';
import { getTraceDetail } from '../api/serviceflow.ts';
import type { AgentRunDetail } from '../types/api.ts';
import { formatDateTime } from '../utils/format.ts';
import { formatRedactedJsonOrText } from '../utils/redact.ts';
import { ErrorBanner } from './ErrorBanner.tsx';
import { StatusBadge } from './StatusBadge.tsx';

interface TraceDrawerProps {
  traceId: string | null;
  token: string;
  onClose: () => void;
}

export function TraceDrawer({ traceId, token, onClose }: TraceDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [data, setData] = useState<AgentRunDetail | null>(null);

  useEffect(() => {
    if (!traceId) {
      setData(null);
      setError(null);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setData(null);

    getTraceDetail(token, traceId, controller.signal)
      .then((res) => setData(res))
      .catch((err) => {
        if (!isAbortError(err)) {
          setError(err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [traceId, token]);

  useEffect(() => {
    if (!traceId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [traceId, onClose]);

  if (!traceId) return null;

  return (
    <div
      className="trace-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Agent Trace 演示调试"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="trace-drawer">
        <header className="trace-header">
          <div className="row-wrap">
            <h2>Trace 详情</h2>
            <StatusBadge label="演示调试 · 已脱敏" tone="warning" />
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            关闭
          </button>
        </header>

        <div className="trace-body">
          <div className="muted" style={{ fontSize: 12 }}>
            Trace ID：<span className="mono">{traceId}</span>（所有模型与工具内容均按纯文本脱敏渲染）
          </div>

          {loading && <div className="muted">正在加载 Trace…</div>}

          {error != null && (
            <ErrorBanner error={error} />
          )}

          {data && (
            <>
              <section className="trace-summary-grid" aria-label="运行汇总">
                <div className="trace-kv">
                  <span>状态</span>
                  <strong>{data.run.status}</strong>
                </div>
                <div className="trace-kv">
                  <span>触发方式</span>
                  <strong>{data.run.triggerType}</strong>
                </div>
                <div className="trace-kv">
                  <span>模型</span>
                  <strong className="mono">{data.run.modelName}</strong>
                </div>
                <div className="trace-kv">
                  <span>总耗时</span>
                  <strong>{data.run.latencyMs != null ? `${data.run.latencyMs} ms` : '—'}</strong>
                </div>
                <div className="trace-kv">
                  <span>Tokens</span>
                  <strong>
                    {data.run.totalTokens ?? 0}
                    <span className="muted" style={{ fontWeight: 400 }}>
                      {' '}({data.run.promptTokens ?? 0}+{data.run.completionTokens ?? 0})
                    </span>
                  </strong>
                </div>
                <div className="trace-kv">
                  <span>开始时间</span>
                  <strong>{formatDateTime(data.run.startedAt)}</strong>
                </div>
              </section>

              <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 14 }}>
                  执行步骤（{data.steps.length}）
                </h3>
                {data.steps.map((step) => (
                  <article
                    key={step.id}
                    className={`trace-step ${step.isError ? 'trace-step-error' : ''}`}
                  >
                    <div className="trace-step-head">
                      <div className="row-wrap">
                        <strong>#{step.stepNo} {step.stepType}</strong>
                        {step.toolName && <StatusBadge label={step.toolName} tone="info" />}
                        {step.isError && <StatusBadge label="工具错误" tone="danger" />}
                      </div>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {step.durationMs != null ? `${step.durationMs} ms` : '—'}
                      </span>
                    </div>

                    {step.argumentsJson && (
                      <div>
                        <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>参数</div>
                        <pre className="trace-pre">{formatRedactedJsonOrText(step.argumentsJson)}</pre>
                      </div>
                    )}

                    {step.content && (
                      <div>
                        <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>文本摘要</div>
                        <pre className="trace-pre">{formatRedactedJsonOrText(step.content)}</pre>
                      </div>
                    )}

                    {step.resultText && (
                      <div>
                        <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>结果</div>
                        <pre className="trace-pre">{formatRedactedJsonOrText(step.resultText)}</pre>
                      </div>
                    )}
                  </article>
                ))}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
