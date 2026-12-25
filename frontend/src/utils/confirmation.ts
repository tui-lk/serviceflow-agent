import type { PendingConfirmationView } from '../types/api.ts';
import { parseApiDate } from './format.ts';

export type ConfirmationEligibility =
  | { canConfirm: true; reason: null }
  | { canConfirm: false; reason: string };

/**
 * 只有当确认方案存在、状态为 PENDING 且未过期时，才允许用户点击“确认改约”。
 */
export function evaluateConfirmationEligibility(
  confirmation: PendingConfirmationView | null | undefined,
  nowMs: number = Date.now(),
): ConfirmationEligibility {
  if (!confirmation) {
    return { canConfirm: false, reason: '当前没有待确认的改约方案' };
  }
  if (confirmation.status !== 'PENDING') {
    if (confirmation.status === 'CONFIRMED') {
      return { canConfirm: false, reason: '方案已确认，正在或等待 Agent 执行' };
    }
    if (confirmation.status === 'CONSUMED') {
      return { canConfirm: false, reason: '方案已执行完成' };
    }
    if (confirmation.status === 'EXPIRED') {
      return { canConfirm: false, reason: '方案已过期，请重新向 Agent 发起改约方案' };
    }
    return { canConfirm: false, reason: `当前状态为 ${confirmation.status}，不可重复确认` };
  }
  if (confirmation.expired) {
    return { canConfirm: false, reason: '方案已过期，请重新准备改约方案' };
  }
  if (confirmation.expiresAt) {
    const expiresMs = parseApiDate(confirmation.expiresAt).getTime();
    if (Number.isFinite(expiresMs) && expiresMs <= nowMs) {
      return { canConfirm: false, reason: '方案已过有效期，请重新准备改约方案' };
    }
  }
  return { canConfirm: true, reason: null };
}
