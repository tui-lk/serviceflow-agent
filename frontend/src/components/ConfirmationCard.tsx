import type { PendingConfirmationView } from '../types/api.ts';
import { parseConfirmationSummary } from '../utils/confirmationSummary.ts';
import { evaluateConfirmationEligibility } from '../utils/confirmation.ts';
import { formatDateTime } from '../utils/format.ts';
import { ArrowRightIcon, CalendarIcon } from './Icons.tsx';
import { ConfirmationStatusBadge } from './StatusBadge.tsx';

interface ConfirmationCardProps {
  confirmation: PendingConfirmationView;
  confirming: boolean;
  onConfirm: (confirmationId: string) => void;
  onRefreshState?: () => void;
}

export function ConfirmationCard({
  confirmation,
  confirming,
  onConfirm,
  onRefreshState,
}: ConfirmationCardProps) {
  const eligibility = evaluateConfirmationEligibility(confirmation);
  const parts = parseConfirmationSummary(confirmation.summary);

  return (
    <section className="confirm-card" aria-label="待确认改约方案">
      <div className="confirm-card-header">
        <span className="confirm-card-title">
          <span style={{ color: 'var(--primary)', display: 'inline-flex' }}>
            <CalendarIcon size={16} />
          </span>
          改约方案确认
        </span>
        <ConfirmationStatusBadge status={confirmation.status} expired={confirmation.expired} />
      </div>

      {parts.parsed && parts.oldPart && parts.newPart ? (
        <>
          {parts.orderLabel && (
            <div className="confirm-compare-order">{parts.orderLabel}</div>
          )}
          <div className="confirm-compare" aria-label="改约前后对比">
            <div className="confirm-compare-side confirm-compare-old">
              <span className="confirm-compare-label">原预约</span>
              <strong>{parts.oldPart.time}</strong>
              {parts.oldPart.technician && (
                <span className="confirm-compare-tech">技师 {parts.oldPart.technician}</span>
              )}
            </div>
            <span className="confirm-compare-arrow" aria-hidden="true">
              <ArrowRightIcon size={18} />
            </span>
            <div className="confirm-compare-side confirm-compare-new">
              <span className="confirm-compare-label">新预约</span>
              <strong>{parts.newPart.time}</strong>
              {parts.newPart.technician && (
                <span className="confirm-compare-tech">技师 {parts.newPart.technician}</span>
              )}
            </div>
          </div>
          <p className="confirm-card-note">确认后才会生效，确认前不会修改你的预约。</p>
        </>
      ) : (
        <p className="confirm-card-summary">{confirmation.summary}</p>
      )}

      <div className="confirm-card-meta">
        <span>订单 #{confirmation.orderId}</span>
        <span>目标时段 #{confirmation.newSlotId}</span>
        <span>有效期至 {formatDateTime(confirmation.expiresAt)}</span>
      </div>

      <div className="confirm-card-actions">
        {eligibility.canConfirm ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={confirming}
            onClick={() => onConfirm(confirmation.id)}
          >
            {confirming ? '正在为你改约…' : '确认改约'}
          </button>
        ) : (
          <button type="button" className="btn btn-subtle" disabled>
            当前不可确认
          </button>
        )}

        {!eligibility.canConfirm && onRefreshState && (
          <button type="button" className="btn btn-subtle btn-sm" onClick={onRefreshState}>
            刷新最新状态
          </button>
        )}
      </div>

      <p className="confirm-card-hint">
        {eligibility.canConfirm
          ? '需由你本人点击「确认改约」后才会生效，不会自动修改预约。'
          : eligibility.reason}
      </p>
    </section>
  );
}
