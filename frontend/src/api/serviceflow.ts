import type {
  AgentRunDetail,
  ChatReply,
  ConversationHistory,
  ConversationView,
  CreateTicketRequest,
  LoginResponse,
  OrderSummary,
  SlotView,
  TicketDetail,
  TicketPage,
  SimilarTicketView,
  UpdateTicketStatusRequest,
} from '../types/api.ts';
import { apiRequest } from './client.ts';

export function loginUser(username: string, password: string): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/api/auth/login', {
    method: 'POST',
    token: '', // login is the one public /api endpoint; no Authorization header is needed
    body: { username, password },
    timeoutMs: 15_000,
  });
}

export function createConversation(token: string, signal?: AbortSignal): Promise<ConversationView> {
  return apiRequest<ConversationView>('/api/conversations', {
    method: 'POST',
    token,
    body: {},
    signal,
  });
}

export function listConversations(token: string, signal?: AbortSignal): Promise<ConversationView[]> {
  return apiRequest<ConversationView[]>('/api/conversations', { token, signal });
}

export function getConversationMessages(
  token: string,
  conversationId: string,
  signal?: AbortSignal,
): Promise<ConversationHistory> {
  return apiRequest<ConversationHistory>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    { token, signal },
  );
}

export function sendConversationMessage(
  token: string,
  conversationId: string,
  content: string,
  signal?: AbortSignal,
): Promise<ChatReply> {
  return apiRequest<ChatReply>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: 'POST',
      token,
      body: { content },
      timeoutMs: 120_000,
      signal,
    },
  );
}

export function confirmReschedule(
  token: string,
  conversationId: string,
  confirmationId: string,
  signal?: AbortSignal,
): Promise<ChatReply> {
  return apiRequest<ChatReply>(
    `/api/conversations/${encodeURIComponent(conversationId)}/confirmations/${encodeURIComponent(confirmationId)}/confirm`,
    {
      method: 'POST',
      token,
      timeoutMs: 120_000,
      signal,
    },
  );
}

export function listOrders(token: string, signal?: AbortSignal): Promise<OrderSummary[]> {
  return apiRequest<OrderSummary[]>('/api/orders', { token, signal });
}

export function getOrder(token: string, orderId: number, signal?: AbortSignal): Promise<OrderSummary> {
  return apiRequest<OrderSummary>(`/api/orders/${orderId}`, { token, signal });
}

export function getAvailableSlots(
  token: string,
  orderId: number,
  signal?: AbortSignal,
): Promise<SlotView[]> {
  return apiRequest<SlotView[]>(`/api/orders/${orderId}/available-slots`, { token, signal });
}

export function listTickets(
  token: string,
  params: { status?: string; page?: number; size?: number } = {},
  signal?: AbortSignal,
): Promise<TicketPage> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  qs.set('page', String(params.page ?? 0));
  qs.set('size', String(params.size ?? 20));
  return apiRequest<TicketPage>(`/api/tickets?${qs.toString()}`, { token, signal });
}

export function getTicketDetail(
  token: string,
  ticketId: number,
  signal?: AbortSignal,
): Promise<TicketDetail> {
  return apiRequest<TicketDetail>(`/api/tickets/${ticketId}`, { token, signal });
}

export function getSimilarTickets(
  token: string,
  ticketId: number,
  signal?: AbortSignal,
): Promise<SimilarTicketView[]> {
  return apiRequest<SimilarTicketView[]>(`/api/tickets/${ticketId}/similar?limit=5`, { token, signal });
}

export function createTicket(
  token: string,
  payload: CreateTicketRequest,
  signal?: AbortSignal,
): Promise<TicketDetail> {
  return apiRequest<TicketDetail>('/api/tickets', {
    method: 'POST',
    token,
    body: payload,
    signal,
  });
}

export function claimTicket(
  token: string,
  ticketId: number,
  signal?: AbortSignal,
): Promise<TicketDetail> {
  return apiRequest<TicketDetail>(`/api/tickets/${ticketId}/claim`, {
    method: 'POST',
    token,
    signal,
  });
}

export function addTicketNote(
  token: string,
  ticketId: number,
  content: string,
  signal?: AbortSignal,
): Promise<TicketDetail> {
  return apiRequest<TicketDetail>(`/api/tickets/${ticketId}/notes`, {
    method: 'POST',
    token,
    body: { content },
    signal,
  });
}

export function updateTicketStatus(
  token: string,
  ticketId: number,
  payload: UpdateTicketStatusRequest,
  signal?: AbortSignal,
): Promise<TicketDetail> {
  return apiRequest<TicketDetail>(`/api/tickets/${ticketId}/status`, {
    method: 'PATCH',
    token,
    body: payload,
    signal,
  });
}

export function getTraceDetail(
  token: string,
  traceId: string,
  signal?: AbortSignal,
): Promise<AgentRunDetail> {
  return apiRequest<AgentRunDetail>(`/api/traces/${encodeURIComponent(traceId)}`, {
    token,
    signal,
  });
}
