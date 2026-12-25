import { useCallback, useEffect, useState } from 'react';
import { isAbortError } from '../api/client.ts';
import { getAvailableSlots, listOrders } from '../api/serviceflow.ts';
import { ErrorBanner } from '../components/ErrorBanner.tsx';
import {
  OrderStatusBadge,
  SlotStatusBadge,
  appointmentStatusLabel,
} from '../components/StatusBadge.tsx';
import type { DemoUser, OrderSummary, SlotView } from '../types/api.ts';
import { formatTimeRange } from '../utils/format.ts';

interface CustomerOrdersPageProps {
  user: DemoUser;
  abortSignal: AbortSignal;
  refreshKey: number;
  onPrefillChat: (text: string) => void;
}

export function CustomerOrdersPage({
  user,
  abortSignal,
  refreshKey,
  onPrefillChat,
}: CustomerOrdersPageProps) {
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null);
  const [slotsByOrder, setSlotsByOrder] = useState<Record<number, SlotView[]>>({});
  const [loadingSlotsFor, setLoadingSlotsFor] = useState<number | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listOrders(user.token, abortSignal);
      setOrders(list);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
    } finally {
      if (!abortSignal.aborted) {
        setLoading(false);
      }
    }
  }, [user.token, abortSignal]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders, refreshKey]);

  const handleToggleSlots = async (orderId: number) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    setLoadingSlotsFor(orderId);
    setError(null);
    try {
      const slots = await getAvailableSlots(user.token, orderId, abortSignal);
      setSlotsByOrder((prev) => ({ ...prev, [orderId]: slots }));
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
    } finally {
      if (!abortSignal.aborted) {
        setLoadingSlotsFor(null);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="page-header">
        <div>
          <h2 className="page-title">订单与预约</h2>
          <p className="page-subtitle">
            查看当前预约安排；选择新时段后将带入智能客服确认。
          </p>
        </div>
        <button type="button" className="btn btn-subtle btn-sm" disabled={loading} onClick={() => void fetchOrders()}>
          {loading ? '刷新中…' : '刷新订单'}
        </button>
      </div>

      {error != null && (
        <ErrorBanner
          error={error}
          onRetry={() => void fetchOrders()}
          onRefreshState={() => void fetchOrders()}
        />
      )}

      {loading && orders.length === 0 ? (
        <div className="card muted">正在加载订单…</div>
      ) : orders.length === 0 ? (
        <div className="card muted">当前账号没有订单</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {orders.map((order) => {
            const expanded = expandedOrderId === order.id;
            const slots = slotsByOrder[order.id] ?? [];
            return (
              <article key={order.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <div className="row-wrap">
                    <h3 style={{ margin: 0, fontSize: 16 }}>
                      订单 #{order.id} · {order.serviceName}
                    </h3>
                    <OrderStatusBadge status={order.orderStatus} />
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleToggleSlots(order.id)}
                  >
                    {expanded ? '收起可改约时段' : '查看可改约时段'}
                  </button>
                </div>

                <div className="muted" style={{ fontSize: 13 }}>
                  服务地址：{order.serviceAddress}
                </div>

                {order.appointment && (
                  <div className="ticket-meta-grid">
                    <div className="trace-kv">
                      <span>当前预约时段 ID</span>
                      <strong className="mono">{order.appointment.slotId}</strong>
                    </div>
                    <div className="trace-kv">
                      <span>预约技师</span>
                      <strong>{order.appointment.technicianName}</strong>
                    </div>
                    <div className="trace-kv">
                      <span>预约时间</span>
                      <strong>{formatTimeRange(order.appointment.startTime, order.appointment.endTime)}</strong>
                    </div>
                    <div className="trace-kv">
                      <span>预约状态</span>
                      <strong>{appointmentStatusLabel(order.appointment.status)}</strong>
                    </div>
                  </div>
                )}

                {expanded && (
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>可改约时段（{slots.length}）</div>
                    {loadingSlotsFor === order.id ? (
                      <div className="muted">正在查询可用时段…</div>
                    ) : slots.length === 0 ? (
                      <div className="muted">当前没有可用时段</div>
                    ) : (
                      <div className="slots-grid">
                        {slots.map((slot) => (
                          <div key={slot.id} className="slot-card">
                            <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                               <strong className="mono">时段 #{slot.id}</strong>
                               <SlotStatusBadge status={slot.status} />
                            </div>
                            <div style={{ fontSize: 13 }}>{slot.technicianName}</div>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {formatTimeRange(slot.startTime, slot.endTime)}
                            </div>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() =>
                                onPrefillChat(
                                  `请帮我把订单 ${order.id} 的${order.serviceName}预约改到 ${slot.id} 这个时段。`,
                                )
                              }
                            >
                              改约到此时段
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
