import assert from 'node:assert/strict';
import test from 'node:test';
import { conversationPreview, conversationPreviewFromText } from '../src/utils/conversationTitle.ts';

test('uses the first user message as the conversation preview', () => {
  const messages = [
    { id: 1, role: 'ASSISTANT', content: '你好', createdAt: '2026-12-25T18:00:00' },
    { id: 2, role: 'USER', content: '  我想改一下我的预约，可以吗？ \n', createdAt: '2026-12-25T18:01:00' },
  ];
  assert.equal(conversationPreview(messages), '我想改一下我的预约，可以吗？');
});

test('truncates a long first message and returns null when there is no user message', () => {
  const long = '请帮我把订单 1001 的日常保洁预约改到明天下午三点左右，然后提醒我带好门禁卡和停车券';
  const preview = conversationPreviewFromText(long);
  assert.ok(preview && preview.endsWith('…'));
  assert.equal(preview?.length, 29);
  assert.equal(conversationPreview([]), null);
  assert.equal(conversationPreviewFromText('   '), null);
});
