import type { AgentProgressEvent } from '../types/api.ts';

export interface AgentProgressStep {
  id: string;
  label: string;
  toolName?: string;
  state: 'running' | 'done' | 'error';
  durationMs: number | null;
}

const TOOL_LABELS: Record<string, string> = {
  get_order_detail: '查询订单与当前预约',
  list_my_orders: '查询我的订单',
  list_available_slots: '查询可改约时段',
  prepare_reschedule: '生成改约方案',
  reschedule_appointment: '提交已确认的改约',
  create_ticket: '创建售后工单',
  list_my_tickets: '查询我的工单',
  get_ticket_detail: '查询工单详情',
  request_human_handoff: '请求人工协助',
  search_sop: '查询售后规则',
};

export function toolDisplayName(toolName: string | null | undefined): string {
  if (!toolName) return '调用工具';
  return TOOL_LABELS[toolName] ?? `调用 ${toolName}`;
}

export function createInitialAgentSteps(): AgentProgressStep[] {
  return [{ id: 'understand', label: '理解你的需求', state: 'running', durationMs: null }];
}

/**
 * Fold real SSE progress events into a small visible checklist.
 * TOOL_STARTED adds a running step; TOOL_FINISHED for the same tool closes it.
 */
export function reduceAgentProgress(
  steps: AgentProgressStep[],
  event: AgentProgressEvent,
): AgentProgressStep[] {
  if (event.type === 'STATUS') {
    if ((event.message || '').includes('最终答复')) {
      return steps.map((step) => (step.state === 'running' ? { ...step, state: 'done' } : step));
    }
    return steps;
  }

  if (event.type === 'TOOL_STARTED') {
    const closed = steps.map((step) => (step.state === 'running' ? { ...step, state: 'done' as const } : step));
    return [
      ...closed,
      {
        id: `tool-${steps.length}`,
        label: toolDisplayName(event.toolName),
        toolName: event.toolName ?? undefined,
        state: 'running',
        durationMs: null,
      },
    ];
  }

  if (event.type === 'TOOL_FINISHED') {
    let index = -1;
    for (let i = steps.length - 1; i >= 0; i -= 1) {
      if (steps[i]!.state === 'running' && steps[i]!.toolName === (event.toolName ?? undefined)) {
        index = i;
        break;
      }
    }
    if (index < 0) {
      return [
        ...steps,
        {
          id: `tool-${steps.length}`,
          label: toolDisplayName(event.toolName),
          toolName: event.toolName ?? undefined,
          state: event.success === false ? 'error' : 'done',
          durationMs: event.durationMs ?? null,
        },
      ];
    }
    return steps.map((step, i) => {
      if (i !== index) return step;
      return {
        ...step,
        state: event.success === false ? ('error' as const) : ('done' as const),
        durationMs: event.durationMs ?? null,
      };
    });
  }

  return steps;
}
