import { useState } from 'react';
import { loginUser } from '../api/serviceflow.ts';
import { ErrorBanner } from '../components/ErrorBanner.tsx';
import { CalendarIcon, ShieldCheckIcon, SparkIcon } from '../components/Icons.tsx';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../config/demoUsers.ts';
import type { DemoAccount, LoginResponse } from '../types/api.ts';

interface LoginPageProps {
  onLogin: (session: LoginResponse) => void;
}

export function LoginPage({ onLogin }: LoginPageProps) {
  const [username, setUsername] = useState('customer_lin');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const loginWith = async (name: string, secret: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await loginUser(name, secret);
      onLogin(session);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const quickLogin = (account: DemoAccount) => {
    setUsername(account.username);
    setPassword(account.password);
    void loginWith(account.username, account.password);
  };

  return (
    <div className="login-shell">
      <div className="login-grid">
        <section className="login-hero">
          <div className="login-hero-mark">
            <SparkIcon size={24} />
          </div>
          <h1>
            到家服务售后，
            <br />
            对话即办妥。
          </h1>
          <p>
            ServiceFlow Agent 为预约改期、服务咨询与人工协同提供清晰、安全、可追踪的智能服务体验。
          </p>
          <div className="login-highlights">
            <div className="login-highlight-item">
              <span className="login-highlight-dot">
                <CalendarIcon size={14} />
              </span>
              <span>查询订单与可用时段，一句话生成改约方案</span>
            </div>
            <div className="login-highlight-item">
              <span className="login-highlight-dot">
                <ShieldCheckIcon size={14} />
              </span>
              <span>涉及预约变更必须由你确认，避免误操作</span>
            </div>
            <div className="login-highlight-item">
              <span className="login-highlight-dot">
                <SparkIcon size={14} />
              </span>
              <span>需要人工时一键生成高优工单并同步坐席</span>
            </div>
          </div>
        </section>

        <section className="login-card card">
          <div style={{ marginBottom: 18 }}>
            <h2 style={{ margin: 0, fontSize: 22, letterSpacing: '-0.02em' }}>登录 ServiceFlow</h2>
            <p className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
              使用账号登录，或直接选择下方体验身份进入。
            </p>
          </div>

          {error != null && (
            <div style={{ marginBottom: 14 }}>
              <ErrorBanner error={error} onDismiss={() => setError(null)} />
            </div>
          )}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void loginWith(username.trim(), password);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <label htmlFor="login-username" style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)' }}>
              用户名
            </label>
            <input
              id="login-username"
              className="field-input"
              autoComplete="username"
              value={username}
              disabled={busy}
              onChange={(event) => setUsername(event.target.value)}
            />
            <label htmlFor="login-password" style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-muted)' }}>
              密码
            </label>
            <input
              id="login-password"
              className="field-input"
              type="password"
              autoComplete="current-password"
              value={password}
              disabled={busy}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary"
              style={{ marginTop: 6, padding: '10px 18px' }}
              disabled={busy || !username.trim() || !password}
            >
              {busy ? '登录中…' : '继续'}
            </button>
          </form>

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px solid var(--border)' }}>
            <div className="muted" style={{ fontSize: 12, fontWeight: 500, marginBottom: 10 }}>
              快捷体验账号
            </div>
            <div className="login-account-list">
              {DEMO_ACCOUNTS.map((account, idx) => (
                <button
                  key={account.id}
                  type="button"
                  className="login-account-btn"
                  disabled={busy}
                  onClick={() => quickLogin(account)}
                >
                  <span
                    className={`avatar ${
                      account.role === 'AGENT' ? 'avatar-agent' : idx === 1 ? 'avatar-alt' : ''
                    }`}
                  >
                    {account.displayName.slice(0, 1)}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {account.displayName}
                      <span className="muted" style={{ fontWeight: 400, fontSize: 12, marginLeft: 6 }}>
                        {account.role === 'AGENT' ? '坐席' : '客户'}
                      </span>
                    </div>
                    <div className="muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {account.description}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
