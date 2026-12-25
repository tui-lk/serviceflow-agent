import type { PendingConfirmationView } from '../types/api.ts';

const STORAGE_PREFIX = 'serviceflow_demo_meta_v1:';

export interface ConversationMetaCache {
  pendingConfirmation: PendingConfirmationView | null;
  lastTraceId: string | null;
  handoffTicketId: number | null;
  updatedAt: number;
}

function buildKey(userId: number, conversationId: string): string {
  return `${STORAGE_PREFIX}u${userId}:c${conversationId}`;
}

function buildUserPrefix(userId: number): string {
  return `${STORAGE_PREFIX}u${userId}:`;
}

/**
 * 演示限制：当前后端 GET /api/conversations/{id}/messages 不返回 pendingConfirmation。
 * 此处仅按 userId + conversationId 严格隔离地暂存最近一次 ChatReply 元数据。
 * 切换演示身份时应调用 clearUserConversationMeta(prevUserId) 防止串号。
 */
export function saveConversationMeta(
  userId: number,
  conversationId: string,
  meta: Omit<ConversationMetaCache, 'updatedAt'>,
): void {
  try {
    const payload: ConversationMetaCache = { ...meta, updatedAt: Date.now() };
    sessionStorage.setItem(buildKey(userId, conversationId), JSON.stringify(payload));
  } catch {
    // 隐私模式或存储配额已满时静默降级
  }
}

export function loadConversationMeta(
  userId: number,
  conversationId: string,
): ConversationMetaCache | null {
  try {
    const raw = sessionStorage.getItem(buildKey(userId, conversationId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConversationMetaCache;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearUserConversationMeta(userId: number): void {
  try {
    const prefix = buildUserPrefix(userId);
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(prefix)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // 忽略
  }
}

export function clearAllDemoMeta(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // 忽略
  }
}
