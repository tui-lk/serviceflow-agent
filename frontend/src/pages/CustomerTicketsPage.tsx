import { useCallback, useEffect, useState } from 'react';
import { isAbortError } from '../api/client.ts';
import { createTicket, getTicketDetail, listOrders, listTickets } from '../api/serviceflow.ts';
import { ErrorBanner } from '../components/ErrorBanner.tsx';
import { SimilarTicketsPanel } from '../components/SimilarTicketsPanel.tsx';
import { TicketPriorityBadge, TicketStatusBadge, ticketTypeLabel } from '../components/StatusBadge.tsx';
import { TicketDetailPane } from '../components/TicketDetailPane.tsx';
import type {
  DemoUser,
  OrderSummary,
  TicketDetail,
  TicketPriority,
  TicketRecord,
  TicketType,
} from '../types/api.ts';
import { formatDateTime } from '../utils/format.ts';

interface CustomerTicketsPageProps {
  user: DemoUser;
  abortSignal: AbortSignal;
  refreshKey: number;
  initialTicketId: number | null;
  onTicketOpened: () => void;
}

const TICKET_TYPES: TicketType[] = [
  'RESCHEDULE',
  'CANCEL',
  'COMPLAINT',
  'AFTER_SALES',
  'INQUIRY',
  'OTHER',
];

export function CustomerTicketsPage({
  user,
  abortSignal,
  refreshKey,
  initialTicketId,
  onTicketOpened,
}: CustomerTicketsPageProps) {
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);

  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // 新建工单表单
  const [showCreate, setShowCreate] = useState(false);
  const [orderId, setOrderId] = useState<string>('');
  const [type, setType] = useState<TicketType>('INQUIRY');
  const [priority, setPriority] = useState<TicketPriority>('MEDIUM');
  const [summary, setSummary] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchList = useCallback(async () => {
    setLoadingList(true);
    try {
      const page = await listTickets(user.token, { page: 0, size: 50 }, abortSignal);
      setTickets(page.items);
      return page.items;
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
      return [];
    } finally {
      if (!abortSignal.aborted) {
        setLoadingList(false);
      }
    }
  }, [user.token, abortSignal]);

  const fetchDetail = useCallback(
    async (ticketId: number) => {
      setLoadingDetail(true);
      try {
        const res = await getTicketDetail(user.token, ticketId, abortSignal);
        setDetail(res);
      } catch (err) {
        if (!isAbortError(err)) {
          setError(err);
        }
      } finally {
        if (!abortSignal.aborted) {
          setLoadingDetail(false);
        }
      }
    },
    [user.token, abortSignal],
  );

  useEffect(() => {
    void listOrders(user.token, abortSignal)
      .then(setOrders)
      .catch(() => {
        // 订单仅用于表单下拉，失败不阻断工单列表
      });
  }, [user.token, abortSignal]);

  useEffect(() => {
    void fetchList().then((items) => {
      if (abortSignal.aborted) return;
      if (initialTicketId != null) {
        setSelectedId(initialTicketId);
        onTicketOpened();
      } else if (selectedId == null && items.length > 0) {
        setSelectedId(items[0].id);
      }
    });
  }, [fetchList, refreshKey, initialTicketId, onTicketOpened, abortSignal, selectedId]);

  useEffect(() => {
    if (selectedId == null) {
      setDetail(null);
      return;
    }
    void fetchDetail(selectedId);
  }, [selectedId, fetchDetail]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!summary.trim() || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const created = await createTicket(
        user.token,
        {
          orderId: orderId ? Number(orderId) : null,
          type,
          priority,
          summary: summary.trim(),
          details: details.trim() || undefined,
        },
        abortSignal,
      );
      setSummary('');
      setDetails('');
      setShowCreate(false);
      await fetchList();
      setSelectedId(created.ticket.id);
      setDetail(created);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
    } finally {
      if (!abortSignal.aborted) {
        setSubmitting(false);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="page-header">
        <div>
          <h2 className="page-title">我的工单</h2>
          <p className="page-subtitle">跟踪售后处理进度与历史记录</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? '收起表单' : '+ 新建工单'}
          </button>
          <button type="button" className="btn btn-subtle btn-sm" disabled={loadingList} onClick={() => void fetchList()}>
            刷新
          </button>
        </div>
      </div>

      {error != null && (
        <ErrorBanner
          error={error}
          onRefreshState={() => {
            setError(null);
            void fetchList();
            if (selectedId != null) void fetchDetail(selectedId);
          }}
          onDismiss={() => setError(null)}
        />
      )}

      {showCreate && (
        <form className="card" onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ fontSize: 14 }}>提交新工单</strong>
          <div className="ticket-meta-grid">
            <label className="trace-kv">
              <span>关联订单（可选）</span>
              <select className="field-input" value={orderId} onChange={(e) => setOrderId(e.target.value)}>
                <option value="">不关联订单</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.id} {o.serviceName}
                  </option>
                ))}
              </select>
            </label>
            <label className="trace-kv">
              <span>工单类型</span>
              <select className="field-input" value={type} onChange={(e) => setType(e.target.value as TicketType)}>
                {TICKET_TYPES.map((t) => (
                  <option key={t} value={t}>{ticketTypeLabel(t)}</option>
                ))}
              </select>
            </label>
            <label className="trace-kv">
              <span>优先级</span>
              <select
                className="field-input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
            </label>
          </div>
          <label className="trace-kv">
            <span>工单摘要 *</span>
            <input
              type="text"
              className="field-input"
              required
              placeholder="简述你的问题"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
            />
          </label>
          <label className="trace-kv">
            <span>详细说明（可选）</span>
            <textarea
              rows={2}
              className="field-textarea"
              placeholder="补充订单情况或时间说明"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </label>
          <div className="row-wrap">
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting || !summary.trim()}>
              {submitting ? '提交中…' : '提交工单'}
            </button>
          </div>
        </form>
      )}

      <div className="split-layout">
        <aside className="card ticket-list-panel">
          {loadingList && tickets.length === 0 ? (
            <div className="muted">正在加载工单…</div>
          ) : tickets.length === 0 ? (
            <div className="muted">暂无工单</div>
          ) : (
            <ul className="ticket-list">
              {tickets.map((ticket) => (
                <li key={ticket.id}>
                  <button
                    type="button"
                    className={`ticket-list-item ${selectedId === ticket.id ? 'ticket-list-item-active' : ''}`}
                    onClick={() => {
                      setError(null);
                      setSelectedId(ticket.id);
                    }}
                  >
                    <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                      <strong style={{ fontSize: 13 }}>#{ticket.id} {ticketTypeLabel(ticket.type)}</strong>
                      <TicketStatusBadge status={ticket.status} />
                    </div>
                    <div className="ticket-list-summary">{ticket.summary}</div>
                    <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                      <TicketPriorityBadge priority={ticket.priority} />
                      <span className="muted" style={{ fontSize: 11 }}>{formatDateTime(ticket.updatedAt)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="card">
          {loadingDetail ? (
            <div className="muted">正在加载工单详情…</div>
          ) : detail ? (
            <>
              <TicketDetailPane
                detail={detail}
                currentUserId={user.id}
                isAgent={false}
                onRefresh={() => selectedId != null && void fetchDetail(selectedId)}
              />
              <SimilarTicketsPanel token={user.token} ticketId={detail.ticket.id} onSelect={setSelectedId} />
            </>
          ) : (
            <div className="muted">请选择左侧工单查看详情</div>
          )}
        </section>
      </div>
    </div>
  );
}
