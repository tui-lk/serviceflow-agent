import { DEMO_ACCOUNTS } from '../config/demoUsers.ts';
import type { DemoUser, LoginResponse } from '../types/api.ts';

const STORAGE_KEY = 'serviceflow_auth_v1';

export function loadAuthSession(nowMs: number = Date.now()): LoginResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as LoginResponse;
    if (!session || typeof session !== 'object' || typeof session.token !== 'string'
      || !session.user || typeof session.user.id !== 'number'
      || !Number.isFinite(Date.parse(session.expiresAt))
      || Date.parse(session.expiresAt) <= nowMs) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveAuthSession(session: LoginResponse): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // storage full/disabled: the in-memory session still works for this tab
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function sessionToDemoUser(session: LoginResponse): DemoUser {
  const account = DEMO_ACCOUNTS.find((item) => item.username === session.user.username);
  return {
    ...session.user,
    token: session.token,
    description: account?.description ?? '',
  };
}
