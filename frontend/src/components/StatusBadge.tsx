interface BadgeProps {
  label: string;
  tone?: 'info' | 'success' | 'warning' | 'danger' | 'neutral';
}

export function StatusBadge({ label, tone = 'neutral' }: BadgeProps) {
  return <span className={`badge badge-${tone}`}>{label}</span>;
}

const TICKET_STATUS_MAP: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
  OPEN: { label: '待处理', tone: 'warning' },
  IN_PROGRESS: { label: '处理中', tone: 'info' },
  RESOLVED: { label: '已解决', tone: 'success' },
  CLOSED: { label: '已关闭', tone: 'neutral' },
};

const PRIORITY_MAP: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
  HIGH: { label: '高优先级', tone: 'danger' },
  MEDIUM: { label: '中优先级', tone: 'warning' },
  LOW: { label: '低优先级', tone: 'neutral' },
};

const CONFIRMATION_STATUS_MAP: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
  PENDING: { label: '待你确认', tone: 'warning' },
  CONFIRMED: { label: '执行中', tone: 'info' },
  CONSUMED: { label: '已完成', tone: 'success' },
  EXPIRED: { label: '已过期', tone: 'danger' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
};

export const TICKET_TYPE_LABELS: Record<string, string> = {
  RESCHEDULE: '预约改期',
  CANCEL: '取消服务',
  COMPLAINT: '投诉建议',
  AFTER_SALES: '售后服务',
  INQUIRY: '业务咨询',
  OTHER: '其他',
};

export const TICKET_EVENT_LABELS: Record<string, string> = {
  CREATED: '创建工单',
  ASSIGNED: '坐席认领',
  AUTO_ASSIGNED: '自动分派',
  NOTE_ADDED: '内部备注',
  STATUS_CHANGED: '状态变更',
  HANDOFF_REQUESTED: '请求转人工',
};

const ORDER_STATUS_MAP: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
  SCHEDULED: { label: '已预约', tone: 'info' },
  COMPLETED: { label: '已完成', tone: 'success' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
};

const APPOINTMENT_STATUS_MAP: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
  SCHEDULED: { label: '已预约', tone: 'info' },
  COMPLETED: { label: '已完成', tone: 'success' },
  CANCELLED: { label: '已取消', tone: 'neutral' },
};

const SLOT_STATUS_MAP: Record<string, { label: string; tone: BadgeProps['tone'] }> = {
  AVAILABLE: { label: '可预约', tone: 'success' },
  BOOKED: { label: '已占用', tone: 'neutral' },
};

export function ticketTypeLabel(type: string): string {
  return TICKET_TYPE_LABELS[type] ?? type;
}

export function ticketEventLabel(eventType: string): string {
  return TICKET_EVENT_LABELS[eventType] ?? eventType;
}

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_MAP[status]?.label ?? status;
}

export function appointmentStatusLabel(status: string): string {
  return APPOINTMENT_STATUS_MAP[status]?.label ?? status;
}

export function slotStatusLabel(status: string): string {
  return SLOT_STATUS_MAP[status]?.label ?? status;
}

export function OrderStatusBadge({ status }: { status: string }) {
  const item = ORDER_STATUS_MAP[status] ?? { label: status, tone: 'neutral' as const };
  return <StatusBadge label={item.label} tone={item.tone} />;
}

export function SlotStatusBadge({ status }: { status: string }) {
  const item = SLOT_STATUS_MAP[status] ?? { label: status, tone: 'neutral' as const };
  return <StatusBadge label={item.label} tone={item.tone} />;
}

export function TicketStatusBadge({ status }: { status: string }) {
  const item = TICKET_STATUS_MAP[status] ?? { label: status, tone: 'neutral' };
  return <StatusBadge label={item.label} tone={item.tone} />;
}

export function TicketPriorityBadge({ priority }: { priority: string }) {
  const item = PRIORITY_MAP[priority] ?? { label: priority, tone: 'neutral' };
  return <StatusBadge label={item.label} tone={item.tone} />;
}

export function ConfirmationStatusBadge({
  status,
  expired,
}: {
  status: string;
  expired?: boolean;
}) {
  if (status === 'PENDING' && expired) {
    return <StatusBadge label="已过期" tone="danger" />;
  }
  const item = CONFIRMATION_STATUS_MAP[status] ?? { label: status, tone: 'neutral' };
  return <StatusBadge label={item.label} tone={item.tone} />;
}
