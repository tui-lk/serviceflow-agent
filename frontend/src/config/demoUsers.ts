import type { DemoAccount } from '../types/api.ts';

/**
 * Local synthetic demo accounts for the JWT login screen.
 * These credentials exist only in the local demo database; never use them in production.
 */
export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    id: 1,
    username: 'customer_lin',
    displayName: '林女士',
    role: 'CUSTOMER',
    password: 'Demo@1234',
    description: '客户 · 订单 1001（日常保洁）/ 1002（空调清洗）',
  },
  {
    id: 2,
    username: 'customer_zhou',
    displayName: '周先生',
    role: 'CUSTOMER',
    password: 'Demo@1234',
    description: '客户 · 订单 1003（日常保洁）',
  },
  {
    id: 3,
    username: 'agent_chen',
    displayName: '陈坐席',
    role: 'AGENT',
    password: 'Demo@1234',
    description: '坐席 · 可查看全部工单并认领/备注/推进状态',
  },
];

export const DEMO_PASSWORD = 'Demo@1234';
