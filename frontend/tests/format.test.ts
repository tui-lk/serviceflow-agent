import assert from 'node:assert/strict';
import test from 'node:test';
import { parseApiDate } from '../src/utils/format.ts';

test('parses timezone-naive backend LocalDateTime values as Asia/Shanghai', () => {
  assert.equal(parseApiDate('2026-12-25T17:00:00').toISOString(), '2026-12-25T09:00:00.000Z');
  assert.equal(parseApiDate('2026-12-25 17:00:00').toISOString(), '2026-12-25T09:00:00.000Z');
});

test('does not apply an extra offset when the API value already has one', () => {
  assert.equal(parseApiDate('2026-12-25T17:00:00+08:00').toISOString(), '2026-12-25T09:00:00.000Z');
  assert.equal(parseApiDate('2026-12-25T09:00:00Z').toISOString(), '2026-12-25T09:00:00.000Z');
});
