import type { ConversationMessageView } from '../types/api.ts';

const MAX_TITLE_LENGTH = 28;

export function conversationPreviewFromText(content: string | null | undefined): string | null {
  const oneLine = (content ?? '').replace(/\s+/g, ' ').trim();
  if (!oneLine) return null;
  return oneLine.length > MAX_TITLE_LENGTH ? `${oneLine.slice(0, MAX_TITLE_LENGTH)}…` : oneLine;
}

export function conversationPreview(messages: ConversationMessageView[]): string | null {
  const firstUserMessage = messages.find((message) => message.role === 'USER' && message.content.trim());
  return firstUserMessage ? conversationPreviewFromText(firstUserMessage.content) : null;
}
