import { useState } from 'react';
import type { TicketDetail, TicketStatus } from '../types/api.ts';
import { formatDateTime } from '../utils/format.ts';
import { getTicketActionState } from '../utils/ticketMachine.ts';
import { ErrorBanner } from './ErrorBanner.tsx';
import { RefreshIcon } from './Icons.tsx';
import {
  StatusBadge,
  ticketEventLabel,
  TicketPriorityBadge,
  TicketStatusBadge,
  ticketTypeLabel,
} from './StatusBadge.tsx';

interface TicketDetailPaneProps {
  detail: TicketDetail;
  currentUserId: number;
  isAgent: boolean;
  busy?: boolean;
  actionError?: unknown;
  onRefresh?: () => void;
  onClaim?: (ticketId: number) => Promise<void> | void;
  onAddNote?: (ticketId: number, content: string) => Promise<void> | void;
  onUpdateStatus?: (ticketId: number, status: TicketStatus, note?: string) => Promise<void> | void;
}

const STATUS_ACTION_LABEL: Record<TicketStatus, string> = {
  OPEN: '待处理',
  IN_PROGRESS: '开始处理',
  RESOLVED: '标记已解决',
  CLOSED: '关闭工单',
};

function actorRoleLabel(role: string): string {
  if (role === 'AGENT') return '坐席';
  if (role === 'CUSTOMER') return '客户';
  if (role === 'SYSTEM') return '系统';
  return role;
}

export function TicketDetailPane({
  detail,
  currentUserId,
  isAgent,
  busy = false,
  actionError,
  onRefresh,
  onClaim,
  onAddNote,
  onUpdateStatus,
}: TicketDetailPaneProps) {
  const [noteContent, setNoteContent] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const { ticket, events } = detail;
  const hasHandoff = events.some((e) => e.eventType === 'HANDOFF_REQUESTED');
  const actions = getTicketActionState(ticket, currentUserId, isAgent);

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteContent.trim();
    if (!trimmed || !onAddNote) return;
    await onAddNote(ticket.id, trimmed);
    setNoteContent('');
  };

  const handleStatusClick = async (target: TicketStatus) => {
    if (!onUpdateStatus) return;
    const trimmedNote = statusNote.trim();
    await onUpdateStatus(ticket.id, target, trimmedNote || undefined);
    setStatusNote('');
  };

  return (
    <div className="ticket-detail">
      <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
        <div className="row-wrap">
          <h3 style={{ margin: 0, fontSize: 18, letterSpacing: '-0.02em' }}>工单 #{ticket.id}</h3>
          <TicketStatusBadge status={ticket.status} />
          <TicketPriorityBadge priority={ticket.priority} />
          {hasHandoff && <StatusBadge label="已转人工" tone="danger" />}
        </div>
        {onRefresh && (
          <button type="button" className="btn btn-subtle btn-sm" disabled={busy} onClick={onRefresh}>
            <RefreshIcon size={13} />
            刷新
          </button>
        )}
      </div>

      <div>
        <div style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.4 }}>{ticket.summary}</div>
        {ticket.details && (
          <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap', fontSize: 13.5 }} className="muted">
            {ticket.details}
          </p>
        )}
      </div>

      <div className="ticket-meta-grid">
        <div className="trace-kv">
          <span>工单类型</span>
          <strong>{ticketTypeLabel(ticket.type)}</strong>
        </div>
        <div className="trace-kv">
          <span>关联订单</span>
          <strong>{ticket.orderId != null ? `#${ticket.orderId}` : '无'}</strong>
        </div>
        <div className="trace-kv">
          <span>客户</span>
          <strong>#{ticket.customerId}</strong>
        </div>
        <div className="trace-kv">
          <span>负责人</span>
          <strong>{ticket.assigneeId != null ? (ticket.assigneeId === currentUserId ? '我' : `坐席 #${ticket.assigneeId}`) : '未认领'}</strong>
        </div>
        <div className="trace-kv">
          <span>创建时间</span>
          <strong>{formatDateTime(ticket.createdAt)}</strong>
        </div>
        <div className="trace-kv">
          <span>最近更新</span>
          <strong>{formatDateTime(ticket.updatedAt)}</strong>
        </div>
      </div>

      {actionError != null && (
        <ErrorBanner error={actionError} onRefreshState={onRefresh} />
      )}

      {isAgent && (
        <section className="ticket-actions-box" aria-label="工单处理">
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <strong style={{ fontSize: 14 }}>处理操作</strong>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!actions.canClaim || busy}
              title={actions.claimReason}
              onClick={() => onClaim?.(ticket.id)}
            >
              {ticket.assigneeId === currentUserId ? '已由我认领' : '认领工单'}
            </button>
          </div>
          {!actions.canClaim && actions.claimReason && (
            <div className="muted" style={{ fontSize: 12 }}>{actions.claimReason}</div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label htmlFor={`status-note-${ticket.id}`} style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)' }}>
              流转状态（可选备注）
            </label>
            <input
              id={`status-note-${ticket.id}`}
              type="text"
              className="field-input"
              placeholder="例如：已电话联系客户并确认完成"
              value={statusNote}
              disabled={!actions.canChangeStatus || busy}
              onChange={(e) => setStatusNote(e.target.value)}
            />
            <div className="row-wrap">
              {actions.allowedNextStatuses.map((target) => (
                <button
                  key={target}
                  type="button"
                  className={`btn btn-sm ${target === 'CLOSED' ? 'btn-danger-soft' : ''}`}
                  disabled={!actions.canChangeStatus || busy}
                  onClick={() => handleStatusClick(target)}
                >
                  {target === 'IN_PROGRESS' && ticket.status === 'RESOLVED'
                    ? '重新打开'
                    : STATUS_ACTION_LABEL[target]}
                </button>
              ))}
            </div>
            {!actions.canChangeStatus && actions.statusDisabledReason && (
              <div className="muted" style={{ fontSize: 12 }}>{actions.statusDisabledReason}</div>
            )}
          </div>

          <form onSubmit={handleNoteSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label htmlFor={`ticket-note-${ticket.id}`} style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)' }}>
              添加内部备注
            </label>
            <textarea
              id={`ticket-note-${ticket.id}`}
              rows={2}
              className="field-textarea"
              placeholder={actions.canAddNote ? '记录沟通进展或处理说明…' : actions.noteDisabledReason}
              value={noteContent}
              disabled={!actions.canAddNote || busy}
              onChange={(e) => setNoteContent(e.target.value)}
            />
            <div>
              <button
                type="submit"
                className="btn btn-sm"
                disabled={!actions.canAddNote || busy || !noteContent.trim()}
              >
                提交备注
              </button>
            </div>
          </form>
        </section>
      )}

      <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h4 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>处理记录（{events.length}）</h4>
        {events.length === 0 ? (
          <div className="muted" style={{ fontSize: 13 }}>暂无记录</div>
        ) : (
          <ul className="timeline">
            {events.map((event) => (
              <li
                key={event.id}
                className={`timeline-item ${event.eventType === 'HANDOFF_REQUESTED' ? 'timeline-item-handoff' : ''}`}
              >
                <div className="timeline-meta">
                  <StatusBadge
                    label={ticketEventLabel(event.eventType)}
                    tone={event.eventType === 'HANDOFF_REQUESTED' ? 'danger' : 'neutral'}
                  />
                  <span>{actorRoleLabel(event.actorRole)}</span>
                  <span>{formatDateTime(event.createdAt)}</span>
                </div>
                <div style={{ whiteSpace: 'pre-wrap', fontSize: 13.5 }}>{event.content}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
