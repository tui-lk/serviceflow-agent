import { mapApiErrorToFriendly } from '../api/errors.ts';

interface ErrorBannerProps {
  error: unknown;
  /**
   * 仅在读请求（GET）或已确认安全的操作上提供直接重试。
   * POST 失败或超时时应优先提供 onRefreshState，防止重复提交。
   */
  onRetry?: () => void;
  onRefreshState?: () => void;
  onDismiss?: () => void;
}

export function ErrorBanner({
  error,
  onRetry,
  onRefreshState,
  onDismiss,
}: ErrorBannerProps) {
  if (!error) return null;

  const friendly = mapApiErrorToFriendly(error);

  return (
    <div className="error-banner" role="alert" aria-live="polite">
      <div className="error-banner-title">{friendly.title}</div>
      <div className="error-banner-detail">{friendly.detail}</div>
      {(onRefreshState || (onRetry && friendly.canDirectRetry) || onDismiss) && (
        <div className="error-banner-actions">
          {onRefreshState && (
            <button type="button" className="btn btn-sm" onClick={onRefreshState}>
              {friendly.shouldRefreshFirst ? '先刷新状态确认结果' : '刷新状态'}
            </button>
          )}
          {onRetry && friendly.canDirectRetry && (
            <button type="button" className="btn btn-sm" onClick={onRetry}>
              重试读取
            </button>
          )}
          {onDismiss && (
            <button type="button" className="btn btn-sm" onClick={onDismiss}>
              关闭提示
            </button>
          )}
        </div>
      )}
    </div>
  );
}
