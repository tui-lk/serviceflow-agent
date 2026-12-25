import { useCallback, useEffect, useRef, useState } from 'react';
import { isAbortError } from '../api/client.ts';
import {
  confirmReschedule,
  createConversation,
  getConversationMessages,
  listConversations,
  listOrders,
} from '../api/serviceflow.ts';
import { streamConversationMessage } from '../api/stream.ts';
import { AgentProgressPanel } from '../components/AgentProgressPanel.tsx';
import { ConfirmationCard } from '../components/ConfirmationCard.tsx';
import { ErrorBanner } from '../components/ErrorBanner.tsx';
import { CalendarIcon, PlusIcon, RefreshIcon, SendUpIcon, SparkIcon } from '../components/Icons.tsx';
import { MarkdownContent } from '../components/MarkdownContent.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { TraceDrawer } from '../components/TraceDrawer.tsx';
import type {
  ConversationMessageView,
  ConversationView,
  DemoUser,
  OrderSummary,
  PendingConfirmationView,
} from '../types/api.ts';
import {
  createInitialAgentSteps,
  reduceAgentProgress,
  type AgentProgressStep,
} from '../utils/agentProgress.ts';
import { conversationPreview, conversationPreviewFromText } from '../utils/conversationTitle.ts';
import { formatDateTime, formatTimeRange } from '../utils/format.ts';
import { saveConversationMeta } from '../utils/storage.ts';

interface CustomerChatPageProps {
  user: DemoUser;
  abortSignal: AbortSignal;
  draftText: string;
  onDraftConsumed: () => void;
  onOpenTicket: (ticketId: number) => void;
  onDataChanged: () => void;
  onNotify: (message: string, tone?: 'default' | 'success' | 'error') => void;
}

export function CustomerChatPage({
  user,
  abortSignal,
  draftText,
  onDraftConsumed,
  onOpenTicket,
  onDataChanged,
  onNotify,
}: CustomerChatPageProps) {
  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [conversationTitles, setConversationTitles] = useState<Record<string, string>>({});
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessageView[]>([]);
  const [orders, setOrders] = useState<OrderSummary[]>([]);

  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmationView | null>(null);
  const [lastTraceId, setLastTraceId] = useState<string | null>(null);
  const [handoffTicketId, setHandoffTicketId] = useState<number | null>(null);

  const [input, setInput] = useState('');
  const [loadingList, setLoadingList] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [creatingConv, setCreatingConv] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [streamProgress, setStreamProgress] = useState('');
  const [progressSteps, setProgressSteps] = useState<AgentProgressStep[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [traceDrawerId, setTraceDrawerId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const titleLoadedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (draftText) {
      setInput(draftText);
      onDraftConsumed();
    }
  }, [draftText, onDraftConsumed]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending, confirming]);

  const loadOrders = useCallback(async () => {
    try {
      const list = await listOrders(user.token, abortSignal);
      setOrders(list);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
    }
  }, [user.token, abortSignal]);

  const loadConversationsList = useCallback(async () => {
    setLoadingList(true);
    try {
      const list = await listConversations(user.token, abortSignal);
      setConversations(list);
      // The conversation API has no title field; derive a short preview from the first user
      // message of each conversation (cached per mount, never stored on the server).
      for (const conversation of list) {
        const convId = conversation.conversationId;
        if (titleLoadedRef.current.has(convId)) continue;
        titleLoadedRef.current.add(convId);
        void getConversationMessages(user.token, convId, abortSignal)
          .then((history) => {
            const preview = conversationPreview(history.messages);
            if (preview) {
              setConversationTitles((prev) => (prev[convId] === preview ? prev : { ...prev, [convId]: preview }));
            }
          })
          .catch((err) => {
            if (!isAbortError(err)) titleLoadedRef.current.delete(convId);
          });
      }
      return list;
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
      return [];
    } finally {
      if (!abortSignal.aborted) {
        setLoadingList(false);
      }
    }
  }, [user.token, abortSignal]);

  const loadMessagesAndMeta = useCallback(
    async (convId: string) => {
      setLoadingMessages(true);
      try {
        const history = await getConversationMessages(user.token, convId, abortSignal);
        setMessages(history.messages);
        titleLoadedRef.current.add(convId);
        const preview = conversationPreview(history.messages);
        if (preview) {
          setConversationTitles((prev) => (prev[convId] === preview ? prev : { ...prev, [convId]: preview }));
        }
        setPendingConfirmation(history.pendingConfirmation ?? null);
        setLastTraceId(history.lastTraceId ?? null);
        setHandoffTicketId(history.handoffTicketId ?? null);
      } catch (err) {
        if (!isAbortError(err)) {
          setError(err);
        }
      } finally {
        if (!abortSignal.aborted) {
          setLoadingMessages(false);
        }
      }
    },
    [user.token, abortSignal],
  );

  useEffect(() => {
    setError(null);
    void loadOrders();
    void loadConversationsList().then((list) => {
      if (abortSignal.aborted) return;
      if (list.length > 0) {
        setSelectedConvId(list[0].conversationId);
      }
    });
  }, [loadOrders, loadConversationsList, abortSignal]);

  useEffect(() => {
    if (!selectedConvId) {
      setMessages([]);
      setPendingConfirmation(null);
      setLastTraceId(null);
      setHandoffTicketId(null);
      return;
    }
    void loadMessagesAndMeta(selectedConvId);
  }, [selectedConvId, loadMessagesAndMeta]);

  const handleRefreshAll = useCallback(async () => {
    setError(null);
    await Promise.all([
      loadOrders(),
      loadConversationsList(),
      selectedConvId ? loadMessagesAndMeta(selectedConvId) : Promise.resolve(),
    ]);
    onDataChanged();
  }, [loadOrders, loadConversationsList, loadMessagesAndMeta, selectedConvId, onDataChanged]);

  const handleCreateConversation = async () => {
    if (creatingConv || sending || confirming) return;
    setError(null);
    setCreatingConv(true);
    try {
      const created = await createConversation(user.token, abortSignal);
      setConversations((prev) => [created, ...prev]);
      setSelectedConvId(created.conversationId);
      setMessages([]);
      setPendingConfirmation(null);
      setLastTraceId(null);
      setHandoffTicketId(null);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
      }
    } finally {
      if (!abortSignal.aborted) {
        setCreatingConv(false);
      }
    }
  };

  const applyChatReply = (convId: string, reply: {
    traceId: string;
    pendingConfirmation: PendingConfirmationView | null;
    handoffTicketId: number | null;
  }) => {
    setPendingConfirmation(reply.pendingConfirmation);
    setLastTraceId(reply.traceId);
    setHandoffTicketId(reply.handoffTicketId);
    saveConversationMeta(user.id, convId, {
      pendingConfirmation: reply.pendingConfirmation,
      lastTraceId: reply.traceId,
      handoffTicketId: reply.handoffTicketId,
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending || confirming) return;

    setError(null);
    setSending(true);
    setStreamProgress('');
    setProgressSteps(createInitialAgentSteps());
    let targetConvId = selectedConvId;

    // 乐观上屏用户消息，避免发送后长时间“无反应”
    const tempId = -Date.now();
    const optimisticMsg: ConversationMessageView = {
      id: tempId,
      role: 'USER',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticMsg]);

    try {
      if (!targetConvId) {
        const created = await createConversation(user.token, abortSignal);
        setConversations((prev) => [created, ...prev]);
        setSelectedConvId(created.conversationId);
        targetConvId = created.conversationId;
      }

      const reply = await streamConversationMessage(
        user.token,
        targetConvId,
        trimmed,
        (event) => {
          setStreamProgress(event.message);
          setProgressSteps((prev) => reduceAgentProgress(prev, event));
        },
        abortSignal,
      );
      setInput('');
      setStreamProgress('');
      const convId = targetConvId as string;
      const title = conversationPreviewFromText(trimmed);
      if (title) {
        titleLoadedRef.current.add(convId);
        setConversationTitles((prev) => (prev[convId] === title ? prev : { ...prev, [convId]: title }));
      }
      applyChatReply(targetConvId, reply);
      const history = await getConversationMessages(user.token, targetConvId, abortSignal);
      setMessages(history.messages);
      if (reply.handoffTicketId != null) {
        onDataChanged();
        onNotify(`已为你创建人工工单 #${reply.handoffTicketId}`, 'success');
      }
    } catch (err) {
      // 发送失败时移除乐观气泡，同时严格保留输入框内容
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      if (!isAbortError(err)) {
        setError(err);
      }
    } finally {
      if (!abortSignal.aborted) {
        setStreamProgress('');
        setProgressSteps([]);
        setSending(false);
      }
    }
  };

  const handleConfirm = async (confirmationId: string) => {
    if (!selectedConvId || confirming || sending) return;
    setError(null);
    setConfirming(true);
    try {
      const reply = await confirmReschedule(user.token, selectedConvId, confirmationId, abortSignal);
      applyChatReply(selectedConvId, reply);
      const history = await getConversationMessages(user.token, selectedConvId, abortSignal);
      setMessages(history.messages);
      await loadOrders();
      onDataChanged();
      onNotify('预约已成功修改', 'success');
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err);
        await loadOrders();
        if (selectedConvId) {
          await loadMessagesAndMeta(selectedConvId);
        }
      }
    } finally {
      if (!abortSignal.aborted) {
        setConfirming(false);
      }
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="chat-layout">
      {/* 左栏：会话列表 */}
      <aside className="card chat-sidebar">
        <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <strong style={{ fontSize: 13.5 }}>对话</strong>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={creatingConv || sending || confirming}
            onClick={() => void handleCreateConversation()}
          >
            <PlusIcon size={13} />
            新对话
          </button>
        </div>

        {loadingList && conversations.length === 0 ? (
          <div className="muted" style={{ fontSize: 12.5 }}>加载中…</div>
        ) : conversations.length === 0 ? (
          <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
            发送第一条消息即可自动创建对话。
          </div>
        ) : (
          <ul className="conv-list">
            {conversations.map((conv) => (
              <li key={conv.conversationId}>
                <button
                  type="button"
                  className={`conv-item ${selectedConvId === conv.conversationId ? 'conv-item-active' : ''}`}
                  disabled={sending || confirming}
                  onClick={() => {
                    setError(null);
                    setSelectedConvId(conv.conversationId);
                  }}
                >
                  <div className="conv-title">{conversationTitles[conv.conversationId] ?? '新对话'}</div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {formatDateTime(conv.updatedAt)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </aside>

      {/* 中栏：对话主区域 */}
      <section className="card chat-main">
        <header className="chat-main-header">
          <div className="row-wrap">
            <span className="brand-mark" style={{ width: 26, height: 26, borderRadius: 7 }}>
              <SparkIcon size={14} />
            </span>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5, lineHeight: 1.2 }}>智能售后助手</div>
              <div className="muted" style={{ fontSize: 11.5 }}>
                {sending ? (streamProgress || '正在处理…') : confirming ? '正在执行改约…' : '在线 · 实时进度'}
              </div>
            </div>
          </div>

          <div className="row-wrap">
            {lastTraceId && (
              <button
                type="button"
                className="btn btn-subtle btn-sm"
                onClick={() => setTraceDrawerId(lastTraceId)}
              >
                执行追踪
              </button>
            )}
            <button
              type="button"
              className="icon-btn"
              title="刷新状态"
              aria-label="刷新状态"
              disabled={sending || confirming}
              onClick={() => void handleRefreshAll()}
            >
              <RefreshIcon size={15} />
            </button>
          </div>
        </header>

        {error != null && (
          <div style={{ padding: '12px 20px 0' }}>
            <ErrorBanner
              error={error}
              onRefreshState={() => void handleRefreshAll()}
              onDismiss={() => setError(null)}
            />
          </div>
        )}

        <div className="chat-messages" aria-live="polite">
          {loadingMessages ? (
            <div className="muted" style={{ margin: 'auto', fontSize: 13 }}>正在载入消息…</div>
          ) : messages.length === 0 ? (
            <div className="chat-empty">
              <div className="login-hero-mark" style={{ width: 42, height: 42, borderRadius: 12, margin: '0 auto' }}>
                <SparkIcon size={20} />
              </div>
              <h3>你好，{user.displayName}</h3>
              <p>我可以帮你查询订单、安排改约，或在需要时为你转接人工客服。</p>
              <div className="row-wrap" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  className="prompt-chip"
                  onClick={() => setInput('我想改一下我的预约，可以吗？')}
                >
                  我想改一下预约
                </button>
                <button
                  type="button"
                  className="prompt-chip"
                  onClick={() => setInput('请帮我把订单 1001 的日常保洁预约改到 5004 这个时段。')}
                >
                  把订单 1001 改到 5004
                </button>
                <button
                  type="button"
                  className="prompt-chip"
                  onClick={() => setInput('这次服务让我非常不满意，我要投诉，并且现在就要转人工客服处理。')}
                >
                  投诉并转人工
                </button>
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'USER';
              return (
                <div
                  key={msg.id}
                  className={`msg-row ${isUser ? 'msg-row-user' : 'msg-row-assistant'}`}
                >
                  <article className={`msg-bubble ${isUser ? 'msg-user' : 'msg-assistant'}`}>
                    <div className={`msg-content ${isUser ? '' : 'md-content'}`}>
                      {isUser ? msg.content : <MarkdownContent content={msg.content} />}
                    </div>
                  </article>
                  <span className="msg-meta">{formatDateTime(msg.createdAt)}</span>
                </div>
              );
            })
          )}

          {sending && (
            <div className="msg-row msg-row-assistant">
              <AgentProgressPanel status={streamProgress} steps={progressSteps} />
            </div>
          )}

          {confirming && (
            <div className="msg-row msg-row-assistant">
              <div className="typing-pill">
                <span className="pulse-dot" />
                <span>正在确认并更新你的预约…</span>
              </div>
            </div>
          )}

          {pendingConfirmation && (
            <div style={{ marginTop: 4, maxWidth: '92%' }}>
              <ConfirmationCard
                confirmation={pendingConfirmation}
                confirming={confirming}
                onConfirm={(id) => void handleConfirm(id)}
                onRefreshState={() => void handleRefreshAll()}
              />
            </div>
          )}

          {handoffTicketId != null && (
            <div className="handoff-banner" role="status">
              <div className="row-wrap">
                <StatusBadge label="已转人工" tone="danger" />
                <span style={{ fontSize: 13.5 }}>
                  已为你生成高优先级工单 <strong>#{handoffTicketId}</strong>
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenTicket(handoffTicketId)}
              >
                查看工单
              </button>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <form className="chat-composer-wrap" onSubmit={(e) => void handleSend(e)}>
          <div className="chat-composer-box">
            <textarea
              rows={1}
              className="chat-composer-input"
              placeholder="描述你的需求，例如「把订单 1001 改到后天上午」"
              value={input}
              disabled={sending || confirming}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
            />
            <button
              type="submit"
              className="btn-send"
              aria-label="发送消息"
              title="发送（Enter）"
              disabled={!input.trim() || sending || confirming}
            >
              <SendUpIcon size={16} />
            </button>
          </div>
          <div className="chat-composer-hint">
            <span>Enter 发送 · Shift+Enter 换行</span>
            <span>涉及预约变更需由你点击确认</span>
          </div>
        </form>
      </section>

      {/* 右栏：我的订单 */}
      <aside className="card chat-orders">
        <div className="row-wrap" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <strong style={{ fontSize: 13.5 }}>我的订单</strong>
          <button
            type="button"
            className="icon-btn"
            style={{ width: 26, height: 26 }}
            title="刷新订单"
            aria-label="刷新订单"
            onClick={() => void loadOrders()}
          >
            <RefreshIcon size={13} />
          </button>
        </div>

        {orders.length === 0 ? (
          <div className="muted" style={{ fontSize: 12.5 }}>暂无订单</div>
        ) : (
          <div className="order-summary-list">
            {orders.map((order) => (
              <div key={order.id} className="order-summary-item">
                <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                  <strong style={{ fontSize: 13.5 }}>{order.serviceName}</strong>
                  <span className="muted mono" style={{ fontSize: 11.5 }}>#{order.id}</span>
                </div>
                {order.appointment ? (
                  <div className="muted" style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div className="row-wrap" style={{ gap: 5 }}>
                      <CalendarIcon size={12} />
                      <span>{formatTimeRange(order.appointment.startTime, order.appointment.endTime)}</span>
                    </div>
                    <div>技师：{order.appointment.technicianName} · 时段 #{order.appointment.slotId}</div>
                  </div>
                ) : (
                  <div className="muted" style={{ fontSize: 12 }}>暂无预约</div>
                )}
                <button
                  type="button"
                  className="btn btn-subtle btn-sm"
                  style={{ marginTop: 4 }}
                  onClick={() => setInput(`我想修改订单 ${order.id}（${order.serviceName}）的预约时间，帮我看看有哪些可用时段。`)}
                >
                  咨询或改约
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>

      <TraceDrawer
        traceId={traceDrawerId}
        token={user.token}
        onClose={() => setTraceDrawerId(null)}
      />
    </div>
  );
}
