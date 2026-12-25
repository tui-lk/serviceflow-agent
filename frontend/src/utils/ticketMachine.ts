import type { TicketRecord, TicketStatus } from '../types/api.ts';

export const TICKET_STATUS_LIST: TicketStatus[] = [
  'OPEN',
  'IN_PROGRESS',
  'RESOLVED',
  'CLOSED',
];

const TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};

export function normalizeTicketStatus(status: string): TicketStatus | null {
  const upper = status.trim().toUpperCase();
  return TICKET_STATUS_LIST.includes(upper as TicketStatus)
    ? (upper as TicketStatus)
    : null;
}

export function getAllowedNextStatuses(current: string): TicketStatus[] {
  const normalized = normalizeTicketStatus(current);
  if (!normalized) return [];
  return [...TRANSITIONS[normalized]];
}

export function canTransitionTicketStatus(current: string, target: TicketStatus): boolean {
  return getAllowedNextStatuses(current).includes(target);
}

export interface TicketActionState {
  canClaim: boolean;
  claimReason?: string;
  canAddNote: boolean;
  noteDisabledReason?: string;
  canChangeStatus: boolean;
  statusDisabledReason?: string;
  allowedNextStatuses: TicketStatus[];
}

export function getTicketActionState(
  ticket: Pick<TicketRecord, 'status' | 'assigneeId'>,
  currentUserId: number,
  isAgent: boolean,
): TicketActionState {
  if (!isAgent) {
    return {
      canClaim: false,
      claimReason: '仅坐席可认领工单',
      canAddNote: false,
      noteDisabledReason: '仅坐席可添加备注',
      canChangeStatus: false,
      statusDisabledReason: '仅坐席可变更状态',
      allowedNextStatuses: [],
    };
  }

  const status = normalizeTicketStatus(ticket.status);
  const assignedToMe = ticket.assigneeId !== null && ticket.assigneeId === currentUserId;
  const assignedToOther = ticket.assigneeId !== null && ticket.assigneeId !== currentUserId;

  const canClaim = !assignedToOther && status === 'OPEN';
  let claimReason: string | undefined;
  if (assignedToOther) {
    claimReason = '工单已被其他坐席认领';
  } else if (status === 'CLOSED') {
    claimReason = '已关闭工单不可认领';
  } else if (assignedToMe) {
    claimReason = '你已认领该工单';
  } else if (status !== 'OPEN') {
    claimReason = '仅待处理（OPEN）工单可认领';
  }

  const canAddNote = status !== 'CLOSED';
  const noteDisabledReason = canAddNote ? undefined : '已关闭工单不能再添加备注';

  const allowedNextStatuses = getAllowedNextStatuses(ticket.status);
  let canChangeStatus = false;
  let statusDisabledReason: string | undefined;

  if (status === 'CLOSED') {
    statusDisabledReason = '工单已关闭（终态），不可再变更状态';
  } else if (ticket.assigneeId === null) {
    statusDisabledReason = '请先认领（claim）工单后再变更状态';
  } else if (assignedToOther) {
    statusDisabledReason = '仅认领人本人可变更该工单状态';
  } else if (allowedNextStatuses.length === 0) {
    statusDisabledReason = '当前状态没有合法的流转目标';
  } else {
    canChangeStatus = true;
  }

  return {
    canClaim,
    claimReason,
    canAddNote,
    noteDisabledReason,
    canChangeStatus,
    statusDisabledReason,
    allowedNextStatuses,
  };
}
