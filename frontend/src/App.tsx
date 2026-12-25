import { Component, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { loginUser } from './api/serviceflow.ts';
import { ErrorBanner } from './components/ErrorBanner.tsx';
import { InfoIcon, LogoutIcon, SparkIcon } from './components/Icons.tsx';
import { ToastContainer } from './components/Toast.tsx';
import type { ToastItem } from './components/Toast.tsx';
import { DEMO_ACCOUNTS } from './config/demoUsers.ts';
import { AgentWorkbenchPage } from './pages/AgentWorkbenchPage.tsx';
import { CustomerChatPage } from './pages/CustomerChatPage.tsx';
import { CustomerOrdersPage } from './pages/CustomerOrdersPage.tsx';
import { CustomerTicketsPage } from './pages/CustomerTicketsPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import type { DemoUser, LoginResponse } from './types/api.ts';
import { clearAuthSession, loadAuthSession, saveAuthSession, sessionToDemoUser } from './utils/authSession.ts';
import { clearUserConversationMeta } from './utils/storage.ts';

type CustomerTab = 'chat' | 'orders' | 'tickets';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="main-container">
          <div className="error-banner" role="alert">
            <div className="error-banner-title">页面出现异常</div>
            <div className="error-banner-detail">{this.state.message}</div>
            <div className="error-banner-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => window.location.reload()}
              >
                刷新页面
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [session, setSession] = useState<LoginResponse | null>(() => loadAuthSession());
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [customerTab, setCustomerTab] = useState<CustomerTab>('chat');
  const [draftText, setDraftText] = useState('');
  const [targetTicketId, setTargetTicketId] = useState<number | null>(null);
  const [dataRefreshKey, setDataRefreshKey] = useState(0);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<unknown>(null);
  const [showInfo, setShowInfo] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const requestScopeRef = useRef<AbortController>(new AbortController());
  const toastIdRef = useRef(1);
  const currentUser: DemoUser | null = session ? sessionToDemoUser(session) : null;

  const notify = useCallback((message: string, tone: ToastItem['tone'] = 'default') => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2600);
  }, []);

  const activateSession = useCallback((next: LoginResponse) => {
    requestScopeRef.current.abort();
    requestScopeRef.current = new AbortController();
    saveAuthSession(next);
    setSwitchError(null);
    setDraftText('');
    setTargetTicketId(null);
    setCustomerTab('chat');
    setSession(next);
    setSessionEpoch((epoch) => epoch + 1);
  }, []);

  const handleLogout = useCallback(() => {
    const leavingUserId = session?.user.id;
    requestScopeRef.current.abort();
    requestScopeRef.current = new AbortController();
    if (leavingUserId != null) {
      clearUserConversationMeta(leavingUserId);
    }
    clearAuthSession();
    setSwitchError(null);
    setDraftText('');
    setTargetTicketId(null);
    setCustomerTab('chat');
    setSession(null);
    setSessionEpoch((epoch) => epoch + 1);
  }, [session]);

  useEffect(() => {
    if (!session) return undefined;
    const expiresAtMs = Date.parse(session.expiresAt);
    if (!Number.isFinite(expiresAtMs)) return undefined;
    const delay = Math.max(0, expiresAtMs - Date.now());
    const timer = window.setTimeout(() => handleLogout(), delay);
    return () => window.clearTimeout(timer);
  }, [session, handleLogout]);

  const handleSwitchUser = async (userId: number) => {
    if (!currentUser || switching) return;
    const account = DEMO_ACCOUNTS.find((item) => item.id === userId);
    if (!account || account.id === currentUser.id) return;
    setSwitching(true);
    setSwitchError(null);
    try {
      const nextSession = await loginUser(account.username, account.password);
      clearUserConversationMeta(currentUser.id);
      activateSession(nextSession);
      notify(`已切换至「${account.displayName}」`);
    } catch (err) {
      setSwitchError(err);
    } finally {
      setSwitching(false);
    }
  };

  const handlePrefillChat = useCallback((text: string) => {
    setDraftText(text);
    setCustomerTab('chat');
  }, []);

  const handleDraftConsumed = useCallback(() => {
    setDraftText('');
  }, []);

  const handleOpenTicket = useCallback((ticketId: number) => {
    setTargetTicketId(ticketId);
    setCustomerTab('tickets');
  }, []);

  const handleTicketOpened = useCallback(() => {
    setTargetTicketId(null);
  }, []);

  const handleDataChanged = useCallback(() => {
    setDataRefreshKey((key) => key + 1);
  }, []);

  if (!currentUser) {
    return (
      <AppErrorBoundary>
        <LoginPage onLogin={activateSession} />
        <ToastContainer items={toasts} />
      </AppErrorBoundary>
    );
  }

  const isAgent = currentUser.role === 'AGENT';
  const scopeSignal = requestScopeRef.current.signal;

  return (
    <AppErrorBoundary>
      <div className="app-shell">
        <header className="topbar">
          <div className="topbar-brand">
            <span className="brand-mark">
              <SparkIcon size={15} />
            </span>
            <h1>ServiceFlow</h1>
          </div>

          <nav className="topbar-nav" aria-label="主导航">
            {isAgent ? (
              <span className="nav-pill nav-pill-active">工单工作台</span>
            ) : (
              <>
                <button
                  type="button"
                  className={`nav-pill ${customerTab === 'chat' ? 'nav-pill-active' : ''}`}
                  onClick={() => setCustomerTab('chat')}
                >
                  智能客服
                </button>
                <button
                  type="button"
                  className={`nav-pill ${customerTab === 'orders' ? 'nav-pill-active' : ''}`}
                  onClick={() => setCustomerTab('orders')}
                >
                  订单与预约
                </button>
                <button
                  type="button"
                  className={`nav-pill ${customerTab === 'tickets' ? 'nav-pill-active' : ''}`}
                  onClick={() => setCustomerTab('tickets')}
                >
                  我的工单
                </button>
              </>
            )}
          </nav>

          <div className="topbar-right">
            <div className="identity-switcher">
              <select
                aria-label="切换账号"
                className="identity-select"
                value={currentUser.id}
                disabled={switching}
                onChange={(event) => void handleSwitchUser(Number(event.target.value))}
              >
                {DEMO_ACCOUNTS.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.displayName} · {account.role === 'AGENT' ? '坐席' : '客户'}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="icon-btn"
              title="关于此演示环境"
              aria-label="关于此演示环境"
              onClick={() => setShowInfo(true)}
            >
              <InfoIcon size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="退出登录"
              aria-label="退出登录"
              onClick={handleLogout}
            >
              <LogoutIcon size={16} />
            </button>
          </div>
        </header>

        {switchError != null && (
          <div className="main-container" style={{ paddingBottom: 0 }}>
            <ErrorBanner error={switchError} onDismiss={() => setSwitchError(null)} />
          </div>
        )}

        <main className="main-container">
          {isAgent ? (
            <AgentWorkbenchPage
              key={`agent-${currentUser.id}-${sessionEpoch}`}
              user={currentUser}
              abortSignal={scopeSignal}
              onNotify={notify}
            />
          ) : customerTab === 'chat' ? (
            <CustomerChatPage
              key={`chat-${currentUser.id}-${sessionEpoch}`}
              user={currentUser}
              abortSignal={scopeSignal}
              draftText={draftText}
              onDraftConsumed={handleDraftConsumed}
              onOpenTicket={handleOpenTicket}
              onDataChanged={handleDataChanged}
              onNotify={notify}
            />
          ) : customerTab === 'orders' ? (
            <CustomerOrdersPage
              key={`orders-${currentUser.id}-${sessionEpoch}`}
              user={currentUser}
              abortSignal={scopeSignal}
              refreshKey={dataRefreshKey}
              onPrefillChat={handlePrefillChat}
            />
          ) : (
            <CustomerTicketsPage
              key={`tickets-${currentUser.id}-${sessionEpoch}`}
              user={currentUser}
              abortSignal={scopeSignal}
              refreshKey={dataRefreshKey}
              initialTicketId={targetTicketId}
              onTicketOpened={handleTicketOpened}
            />
          )}
        </main>

        {showInfo && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="关于演示环境"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowInfo(false);
            }}
          >
            <div className="modal-card">
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>关于此演示环境</h2>
                <button type="button" className="btn btn-subtle btn-sm" onClick={() => setShowInfo(false)}>
                  关闭
                </button>
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13.5, lineHeight: 1.65 }}>
                这是一个面向「到家服务预约售后」的 AI 工单系统演示，所有订单、技师和客户账号均为合成数据。
              </p>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div>• 登录使用 <code>/api/auth/login</code> 获取 JWT，默认演示密码：<code>Demo@1234</code></div>
                <div>• 对话通过 SSE 实时推送处理进度，涉及改约必须点击按钮确认</div>
                <div>• 切换右上角账号会重新登录并中止上一个身份的在途请求</div>
              </div>
            </div>
          </div>
        )}

        <ToastContainer items={toasts} />
      </div>
    </AppErrorBoundary>
  );
}
