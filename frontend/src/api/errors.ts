import type { ApiErrorBody } from '../types/api.ts';

export type ApiErrorKind =
  | 'HTTP'
  | 'TIMEOUT'
  | 'NETWORK'
  | 'ABORTED'
  | 'PARSE';

export class ServiceFlowApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly kind: ApiErrorKind;
  readonly timestamp?: string;
  readonly method: string;
  readonly isMutating: boolean;

  constructor(params: {
    message: string;
    status: number;
    code: string;
    kind: ApiErrorKind;
    method: string;
    timestamp?: string;
  }) {
    super(params.message);
    this.name = 'ServiceFlowApiError';
    this.status = params.status;
    this.code = params.code;
    this.kind = params.kind;
    this.timestamp = params.timestamp;
    this.method = params.method.toUpperCase();
    this.isMutating = this.method !== 'GET' && this.method !== 'HEAD';
  }
}

export interface FriendlyErrorMessage {
  title: string;
  detail: string;
  shouldRefreshFirst: boolean;
  canDirectRetry: boolean;
}

const CODE_MESSAGES: Record<string, { title: string; detail: string }> = {
  UNAUTHORIZED: {
    title: '未认证（401）',
    detail: '缺少有效的演示 Bearer Token，请切换演示身份或检查前端本地配置。',
  },
  INVALID_TOKEN: {
    title: '令牌无效（401）',
    detail: '当前演示 Token 未被后端识别，请确认数据库已初始化演示账号。',
  },
  INVALID_CREDENTIALS: {
    title: '账号或密码不正确（401）',
    detail: '请检查用户名和密码；本地演示账号统一使用 Demo@1234。',
  },
  RATE_LIMITED: {
    title: '操作太频繁（429）',
    detail: '已触发 Redis 固定窗口限流，请稍等一分钟再试。',
  },
  AGENT_ONLY: {
    title: '仅限坐席操作（403）',
    detail: '当前演示身份为客户，无法执行坐席工单操作；请切换为「陈坐席」。',
  },
  CUSTOMER_ONLY: {
    title: '仅限客户操作（403）',
    detail: '当前演示身份为坐席，请切换为「林女士」或「周先生」。',
  },
  CONVERSATION_ACCESS_DENIED: {
    title: '无权访问该会话（403）',
    detail: '该会话属于其他客户，请返回自己的会话列表。',
  },
  TICKET_ACCESS_DENIED: {
    title: '无权访问该工单（403）',
    detail: '客户只能查看本人名下的工单。',
  },
  TRACE_ACCESS_DENIED: {
    title: '无权查看 Trace（403）',
    detail: '客户只能查看本人会话对应的 Trace 记录。',
  },
  CONVERSATION_NOT_FOUND: {
    title: '会话不存在（404）',
    detail: '未找到对应会话，请新建会话后继续。',
  },
  CONFIRMATION_NOT_IN_CONVERSATION: {
    title: '确认方案与会话不匹配（404）',
    detail: '该待确认方案不属于当前会话，已阻止确认。',
  },
  TICKET_NOT_FOUND: {
    title: '工单不存在（404）',
    detail: '未找到对应工单，请刷新列表。',
  },
  ORDER_NOT_FOUND: {
    title: '订单不存在（404）',
    detail: '未找到对应订单，请刷新订单列表。',
  },
  CONFIRMATION_EXPIRED: {
    title: '改约方案已过期（409）',
    detail: '该方案已超过确认有效期，请刷新状态后重新让 Agent 准备新方案。',
  },
  SLOT_EXPIRED: {
    title: '时段已过期（409）',
    detail: '该时段已开始或已结束，请刷新可用时段后重新选择。',
  },
  SLOT_UNAVAILABLE: {
    title: '时段不可用（409）',
    detail: '该时段可能已被占用或状态发生了变化，请刷新后重新选择。',
  },
  CONFIRMATION_ALREADY_USED: {
    title: '改约方案已使用（409）',
    detail: '该方案已经被消费执行过，请刷新订单与工单确认最新结果。',
  },
  CONFIRMATION_NOT_CONFIRMED: {
    title: '方案尚未确认（409）',
    detail: '请先通过「确认改约」按钮显式确认方案。',
  },
  TICKET_NOT_CLAIMED: {
    title: '请先认领工单（409）',
    detail: '必须先点击「认领（Claim）」成为负责人后，才能变更工单状态。',
  },
  TICKET_ALREADY_ASSIGNED: {
    title: '工单已被认领（409）',
    detail: '该工单已分配给其他坐席，请刷新列表查看最新状态。',
  },
  TICKET_ASSIGNED_TO_ANOTHER_AGENT: {
    title: '非本人认领的工单（403）',
    detail: '只有认领该工单的坐席本人可以变更状态。',
  },
  TICKET_CLOSED: {
    title: '工单已关闭（409）',
    detail: '已关闭（CLOSED）为终态，无法再添加备注或变更状态。',
  },
  INVALID_TICKET_TRANSITION: {
    title: '非法状态流转（409）',
    detail: '当前工单状态不允许切换到目标状态，请刷新工单详情。',
  },
  AGENT_EXECUTION_FAILED: {
    title: 'Agent 执行失败（502）',
    detail: '模型调用或 MCP 工具执行异常，未误报成功。请先刷新会话、订单与工单确认实际状态。',
  },
  MODEL_NOT_CONFIGURED: {
    title: '未配置大模型 Key（503）',
    detail: '后端未检测到 DEEPSEEK_API_KEY，聊天暂不可用；订单与工单查看功能不受影响。',
  },
};

export function createHttpApiError(
  method: string,
  status: number,
  body: ApiErrorBody | null,
  fallbackText?: string,
): ServiceFlowApiError {
  const code = body?.code?.trim() || `HTTP_${status}`;
  const message =
    body?.message?.trim() ||
    fallbackText?.trim() ||
    `请求失败（HTTP ${status}）`;
  return new ServiceFlowApiError({
    status,
    code,
    message,
    kind: 'HTTP',
    method,
    timestamp: body?.timestamp,
  });
}

export function mapApiErrorToFriendly(error: unknown): FriendlyErrorMessage {
  if (error instanceof ServiceFlowApiError) {
    if (error.kind === 'ABORTED') {
      return {
        title: '请求已取消',
        detail: '已中断上一个请求（例如切换了演示身份）。',
        shouldRefreshFirst: false,
        canDirectRetry: false,
      };
    }

    if (error.kind === 'TIMEOUT') {
      return {
        title: '请求超时（> 120s）',
        detail: error.isMutating
          ? '服务器处理耗时过长，操作可能已在后端生效。请先刷新会话、订单与工单确认状态，再决定是否重新提交。'
          : '等待后端响应超时，请确认后端服务是否正常运行后重试。',
        shouldRefreshFirst: error.isMutating,
        canDirectRetry: !error.isMutating,
      };
    }

    if (error.kind === 'NETWORK') {
      return {
        title: '无法连接后端服务',
        detail: error.isMutating
          ? '网络中断或后端未启动。为避免重复执行，请先确认后端恢复并刷新状态，再决定是否重新发起。'
          : '请确认 Spring Boot 后端已启动（默认 http://127.0.0.1:18080，可通过 VITE_API_BASE_URL 修改）且 Vite 代理正常。',
        shouldRefreshFirst: error.isMutating,
        canDirectRetry: !error.isMutating,
      };
    }

    const mapped = CODE_MESSAGES[error.code];
    if (mapped) {
      return {
        title: mapped.title,
        detail: `${mapped.detail}${error.message ? `（后端提示：${error.message}）` : ''}`,
        shouldRefreshFirst: error.isMutating && (error.status >= 500 || error.status === 409),
        canDirectRetry: !error.isMutating && error.status >= 500,
      };
    }

    if (error.status === 409) {
      return {
        title: '状态冲突或确认已失效（409）',
        detail: `${error.message}。请刷新最新状态后再操作。`,
        shouldRefreshFirst: true,
        canDirectRetry: false,
      };
    }

    return {
      title: `请求失败（${error.status} · ${error.code}）`,
      detail: error.message,
      shouldRefreshFirst: error.isMutating && error.status >= 500,
      canDirectRetry: !error.isMutating,
    };
  }

  return {
    title: '发生未知错误',
    detail: error instanceof Error ? error.message : String(error),
    shouldRefreshFirst: false,
    canDirectRetry: false,
  };
}
