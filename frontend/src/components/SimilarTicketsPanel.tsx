import { useEffect, useState } from 'react';
import { isAbortError } from '../api/client.ts';
import { getSimilarTickets } from '../api/serviceflow.ts';
import type { SimilarTicketView } from '../types/api.ts';
import { TicketPriorityBadge, TicketStatusBadge, ticketTypeLabel } from './StatusBadge.tsx';

interface SimilarTicketsPanelProps {
  token: string;
  ticketId: number;
  onSelect: (ticketId: number) => void;
}

export function SimilarTicketsPanel({ token, ticketId, onSelect }: SimilarTicketsPanelProps) {
  const [similar, setSimilar] = useState<SimilarTicketView[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setSimilar([]);
    getSimilarTickets(token, ticketId, controller.signal)
      .then((items) => setSimilar(items))
      .catch((err) => {
        if (!isAbortError(err)) setSimilar([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token, ticketId]);

  if (loading) {
    return <div className="similar-tickets muted" style={{ fontSize: 12.5 }}>正在查找相似工单…</div>;
  }
  if (similar.length === 0) return null;

  return (
    <section className="similar-tickets" aria-label="相似工单">
      <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <h4 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>相似历史工单（{similar.length}）</h4>
        <span className="muted" style={{ fontSize: 12 }}>按文本与订单规则匹配</span>
      </div>
      <ul className="similar-ticket-list">
        {similar.map((item) => (
          <li key={item.id}>
            <button type="button" className="similar-ticket-item" onClick={() => onSelect(item.id)}>
              <div className="row-wrap" style={{ justifyContent: 'space-between', width: '100%' }}>
                <span className="row-wrap">
                  <strong>#{item.id} {ticketTypeLabel(item.type)}</strong>
                  <TicketStatusBadge status={item.status} />
                  <TicketPriorityBadge priority={item.priority} />
                </span>
                <span className="muted" style={{ fontSize: 12 }}>匹配 {Math.round(item.score * 100)}%</span>
              </div>
              <span style={{ fontWeight: 500 }}>{item.summary}</span>
              <span className="muted" style={{ fontSize: 12 }}>{item.reason}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
