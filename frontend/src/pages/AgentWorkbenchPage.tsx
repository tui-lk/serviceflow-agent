import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAbortError } from '../api/client.ts';
import {
  addTicketNote,
  claimTicket,
  getTicketDetail,
  listTickets,
  updateTicketStatus,
} from '../api/serviceflow.ts';
import { ErrorBanner } from '../components/ErrorBanner.tsx';
import { RefreshIcon } from '../components/Icons.tsx';
import { SimilarTicketsPanel } from '../components/SimilarTicketsPanel.tsx';
import {
  StatusBadge,
  TicketPriorityBadge,
  TicketStatusBadge,
  ticketTypeLabel,
} from '../components/StatusBadge.tsx';
import { TicketDetailPane } from '../components/TicketDetailPane.tsx';
import type { DemoUser, TicketDetail, TicketRecord, TicketStatus } from '../types/api.ts';
import { formatDateTime } from '../utils/format.ts';

interface AgentWorkbenchPageProps {
  user: DemoUser;
  abortSignal: AbortSignal;
  onNotify: (message: string, tone?: 'default' | 'success' | 'error') => void;
}

const PAGE_SIZE = 50;

export function AgentWorkbenchPage({ user, abortSignal, onNotify }: AgentWorkbenchPageProps) {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [page, setPage] = useState(0);

  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);

  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [listError, setListError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const fetchList = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const res = await listTickets(
        user.token,
        { status: statusFilter || undefined, page, size: PAGE_SIZE },
        abortSignal,
      );
      setTickets(res.items);
      setTotal(res.total);
      return res.items;
    } catch (err) {
      if (!isAbortError(err)) {
        setListError(err);
      }
      return [];
    } finally {
      if (!abortSignal.aborted) {
        setLoadingList(false);
      }
    }
  }, [user.token, statusFilter, page, abortSignal]);

  const fetchDetail = useCallback(
    async (ticketId: number) => {
      setLoadingDetail(true);
      try {
        const res = await getTicketDetail(user.token, ticketId, abortSignal);
        setDetail(res);
      } catch (err) {
        if (!isAbortError(err)) {
          setActionError(err);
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
    void fetchList().then((items) => {
      if (abortSignal.aborted) return;
      if (items.length > 0 && (selectedId == null || !items.some((t) => t.id === selectedId))) {
        setSelectedId(items[0].id);
      } else if (items.length === 0) {
        setSelectedId(null);
        setDetail(null);
      }
    });
  }, [fetchList, abortSignal, selectedId]);

  useEffect(() => {
    if (selectedId == null) {
      setDetail(null);
      return;
    }
    setActionError(null);
    void fetchDetail(selectedId);
  }, [selectedId, fetchDetail]);

  const stats = useMemo(() => {
    const open = tickets.filter((t) => t.status === 'OPEN').length;
    const inProgress = tickets.filter((t) => t.status === 'IN_PROGRESS').length;
    const high = tickets.filter((t) => t.priority === 'HIGH' && t.status !== 'CLOSED').length;
    const resolved = tickets.filter((t) => t.status === 'RESOLVED').length;
    return { open, inProgress, high, resolved };
  }, [tickets]);

  const filteredTickets = useMemo(() => {
    if (!priorityFilter) return tickets;
    return tickets.filter((t) => t.priority === priorityFilter);
  }, [tickets, priorityFilter]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const runAction = async (
    ticketId: number,
    fn: () => Promise<TicketDetail>,
    successMsg: string,
  ) => {
    if (actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const updated = await fn();
      setDetail(updated);
      await fetchList();
      onNotify(successMsg, 'success');
    } catch (err) {
      if (!isAbortError(err)) {
        setActionError(err);
        await Promise.all([fetchDetail(ticketId), fetchList()]);
      }
    } finally {
      if (!abortSignal.aborted) {
        setActionBusy(false);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="page-header">
        <div>
          <h2 className="page-title">工单工作台</h2>
          <p className="page-subtitle">集中处理客户售后、改约记录与人工转接请求</p>
        </div>
        <button
          type="button"
          className="btn btn-subtle btn-sm"
          disabled={loadingList || actionBusy}
          onClick={() => {
            void fetchList();
            if (selectedId != null) void fetchDetail(selectedId);
          }}
        >
          <RefreshIcon size={13} />
          刷新队列
        </button>
      </div>

      {/* 顶部概览指标 */}
      <div className="metrics-grid">
        <div className="metric-card">
          <span className="metric-label">待处理</span>
          <span className="metric-value">{stats.open}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">处理中</span>
          <span className="metric-value metric-primary">{stats.inProgress}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">未关闭高优</span>
          <span className="metric-value metric-danger">{stats.high}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">已解决</span>
          <span className="metric-value metric-success">{stats.resolved}</span>
        </div>
      </div>

      {/* 筛选栏 */}
      <div className="card row-wrap" style={{ gap: 12, padding: '12px 16px' }}>
        <label className="row-wrap" style={{ fontSize: 13 }}>
          <span className="muted">状态</span>
          <select
            className="field-input"
            style={{ width: 'auto', padding: '5px 10px' }}
            value={statusFilter}
            onChange={(e) => {
              setPage(0);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="">全部状态</option>
            <option value="OPEN">待处理</option>
            <option value="IN_PROGRESS">处理中</option>
            <option value="RESOLVED">已解决</option>
            <option value="CLOSED">已关闭</option>
          </select>
        </label>

        <label className="row-wrap" style={{ fontSize: 13 }}>
          <span className="muted">优先级</span>
          <select
            className="field-input"
            style={{ width: 'auto', padding: '5px 10px' }}
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">全部优先级</option>
            <option value="HIGH">高优先级</option>
            <option value="MEDIUM">中优先级</option>
            <option value="LOW">低优先级</option>
          </select>
        </label>

        <span className="muted" style={{ fontSize: 12.5 }}>
          共 {total} 条 · 第 {page + 1}/{totalPages} 页
        </span>

        <div className="row-wrap" style={{ marginLeft: 'auto' }}>
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            disabled={page <= 0 || loadingList}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            上一页
          </button>
          <button
            type="button"
            className="btn btn-subtle btn-sm"
            disabled={page + 1 >= totalPages || loadingList}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </button>
        </div>
      </div>

      {listError != null && (
        <ErrorBanner
          error={listError}
          onRetry={() => void fetchList()}
          onRefreshState={() => void fetchList()}
        />
      )}

      <div className="split-layout">
        <aside className="card ticket-list-panel">
          {loadingList && tickets.length === 0 ? (
            <div className="muted" style={{ padding: 12, fontSize: 13 }}>正在加载工单…</div>
          ) : filteredTickets.length === 0 ? (
            <div className="muted" style={{ padding: 12, fontSize: 13 }}>当前筛选条件下没有工单</div>
          ) : (
            <ul className="ticket-list">
              {filteredTickets.map((ticket) => {
                const isHigh = ticket.priority === 'HIGH';
                return (
                  <li key={ticket.id}>
                    <button
                      type="button"
                      className={`ticket-list-item ${isHigh ? 'ticket-list-item-high' : ''} ${
                        selectedId === ticket.id ? 'ticket-list-item-active' : ''
                      }`}
                      onClick={() => {
                        setActionError(null);
                        setSelectedId(ticket.id);
                      }}
                    >
                      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                        <strong style={{ fontSize: 13 }}>
                          #{ticket.id} {ticketTypeLabel(ticket.type)}
                        </strong>
                        <TicketStatusBadge status={ticket.status} />
                      </div>
                      <div className="ticket-list-summary">{ticket.summary}</div>
                      <div className="row-wrap" style={{ justifyContent: 'space-between', marginTop: 2 }}>
                        <div className="row-wrap">
                          <TicketPriorityBadge priority={ticket.priority} />
                          {ticket.assigneeId != null && (
                            <StatusBadge
                              label={ticket.assigneeId === user.id ? '我负责' : `坐席 #${ticket.assigneeId}`}
                              tone="neutral"
                            />
                          )}
                        </div>
                        <span className="muted" style={{ fontSize: 11 }}>{formatDateTime(ticket.updatedAt)}</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <section className="card">
          {loadingDetail ? (
            <div className="muted" style={{ fontSize: 13 }}>正在加载工单详情…</div>
          ) : detail ? (
            <>
              <TicketDetailPane
                detail={detail}
                currentUserId={user.id}
                isAgent
                busy={actionBusy}
                actionError={actionError}
                onRefresh={() => selectedId != null && void fetchDetail(selectedId)}
                onClaim={(id) =>
                  runAction(id, () => claimTicket(user.token, id, abortSignal), `已认领工单 #${id}`)
                }
                onAddNote={(id, content) =>
                  runAction(id, () => addTicketNote(user.token, id, content, abortSignal), '备注已保存')
                }
                onUpdateStatus={(id, status: TicketStatus, note) =>
                  runAction(
                    id,
                    () => updateTicketStatus(user.token, id, { status, note }, abortSignal),
                    '工单状态已更新',
                  )
                }
              />
              <SimilarTicketsPanel token={user.token} ticketId={detail.ticket.id} onSelect={setSelectedId} />
            </>
          ) : (
            <div className="muted" style={{ fontSize: 13 }}>请选择左侧工单查看详情并处理</div>
          )}
        </section>
      </div>
    </div>
  );
}
