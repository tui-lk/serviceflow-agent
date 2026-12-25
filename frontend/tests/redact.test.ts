import assert from 'node:assert/strict';
import test from 'node:test';
import { formatRedactedJsonOrText } from '../src/utils/redact.ts';

test('redacts sensitive JSON keys and bearer/sk strings', () => {
  const input = JSON.stringify({
    order_id: 1001,
    authorization: 'Bearer secret-token-123',
    api_key: 'sk-1234567890abcdef',
    note: 'using Bearer another-token and sk-abcdef123456',
  });
  const output = formatRedactedJsonOrText(input);
  assert.doesNotMatch(output, /secret-token-123/);
  assert.doesNotMatch(output, /sk-1234567890abcdef/);
  assert.doesNotMatch(output, /another-token/);
  assert.match(output, /\[REDACTED\]/);
  assert.match(output, /1001/);
});
