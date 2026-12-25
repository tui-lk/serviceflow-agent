export type UserRole = 'CUSTOMER' | 'AGENT';

export interface DemoUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  token: string;
  description: string;
}

export interface AuthUserView {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
}

export interface LoginResponse {
  token: string;
  tokenType: string;
  expiresInSeconds: number;
  expiresAt: string;
  user: AuthUserView;
}

export interface DemoAccount {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  description: string;
  password: string;
}

export interface ApiErrorBody {
  timestamp?: string;
  status?: number;
  code?: string;
  message?: string;
}

export interface ConversationView {
  conversationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationMessageView {
  id: number;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM' | string;
  content: string;
  createdAt: string;
}

export interface ConversationHistory {
  conversationId: string;
  messages: ConversationMessageView[];
  pendingConfirmation: PendingConfirmationView | null;
  lastTraceId: string | null;
  handoffTicketId: number | null;
}

export type ConfirmationStatus = 'PENDING' | 'CONFIRMED' | 'CONSUMED' | 'CANCELLED' | 'EXPIRED' | string;

export interface PendingConfirmationView {
  id: string;
  orderId: number;
  newSlotId: number;
  status: ConfirmationStatus;
  summary: string;
  expiresAt: string | null;
  expired: boolean;
}

export interface ChatReply {
  conversationId: string;
  traceId: string;
  reply: string;
  pendingConfirmation: PendingConfirmationView | null;
  handoffTicketId: number | null;
}

export interface AgentProgressEvent {
  type: 'STATUS' | 'TOOL_STARTED' | 'TOOL_FINISHED' | string;
  message: string;
  toolName: string | null;
  success: boolean | null;
  durationMs: number | null;
}

export interface AppointmentView {
  id: number;
  orderId: number;
  slotId: number;
  technicianId: number;
  technicianName: string;
  startTime: string;
  endTime: string;
  status: string;
}

export interface OrderSummary {
  id: number;
  customerId: number;
  serviceItemId: number;
  serviceName: string;
  serviceAddress: string;
  orderStatus: string;
  createdAt: string;
  appointment: AppointmentView | null;
}

export interface SlotView {
  id: number;
  serviceItemId: number;
  technicianId: number;
  technicianName: string;
  startTime: string;
  endTime: string;
  status: string;
}

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketType = 'RESCHEDULE' | 'CANCEL' | 'COMPLAINT' | 'AFTER_SALES' | 'INQUIRY' | 'OTHER';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH';

export interface TicketRecord {
  id: number;
  customerId: number;
  orderId: number | null;
  type: TicketType | string;
  status: TicketStatus | string;
  priority: TicketPriority | string;
  summary: string;
  details: string | null;
  assigneeId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketEventRecord {
  id: number;
  ticketId: number;
  eventType: string;
  actorUserId: number | null;
  actorRole: string;
  content: string;
  metadataJson: string | null;
  createdAt: string;
}

export interface TicketPage {
  items: TicketRecord[];
  total: number;
  page: number;
  size: number;
}

export interface TicketDetail {
  ticket: TicketRecord;
  events: TicketEventRecord[];
}

export interface SimilarTicketView {
  id: number;
  type: string;
  status: string;
  priority: string;
  summary: string;
  score: number;
  reason: string;
}

export interface CreateTicketRequest {
  orderId?: number | null;
  type: TicketType;
  summary: string;
  details?: string;
  priority?: TicketPriority;
}

export interface UpdateTicketStatusRequest {
  status: TicketStatus;
  note?: string;
}

export interface AgentRunRecord {
  id: number;
  traceId: string;
  conversationId: string;
  customerId: number;
  triggerType: string;
  modelName: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  latencyMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  finishReason: string | null;
  handoffTicketId: number | null;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface AgentStepRecord {
  id: number;
  runId: number;
  stepNo: number;
  stepType: 'LLM_CALL' | 'TOOL_CALL' | string;
  toolName: string | null;
  argumentsJson: string | null;
  content: string | null;
  resultText: string | null;
  isError: boolean | null;
  durationMs: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  createdAt: string;
}

export interface AgentRunDetail {
  run: AgentRunRecord;
  steps: AgentStepRecord[];
}
