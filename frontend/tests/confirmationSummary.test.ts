import assert from 'node:assert/strict';
import test from 'node:test';
import { parseConfirmationSummary } from '../src/utils/confirmationSummary.ts';

const STANDARD_SUMMARY =
  '订单 #1001（日常保洁）的预约：2026-12-27 09:00–11:00（李阿姨）→ 2026-12-28 09:00–11:00（李阿姨）。确认后才会生效。';

test('parses the backend summary into old and new appointment halves', () => {
  const parts = parseConfirmationSummary(STANDARD_SUMMARY);
  assert.equal(parts.parsed, true);
  assert.equal(parts.orderLabel, '订单 #1001（日常保洁）的预约');
  assert.deepEqual(parts.oldPart, {
    time: '2026-12-27 09:00–11:00',
    technician: '李阿姨',
    raw: '2026-12-27 09:00–11:00（李阿姨）',
  });
  assert.deepEqual(parts.newPart, {
    time: '2026-12-28 09:00–11:00',
    technician: '李阿姨',
    raw: '2026-12-28 09:00–11:00（李阿姨）',
  });
});

test('strips the confirmation sentence and supports text without a leading order label', () => {
  const parts = parseConfirmationSummary('2026-12-27 09:00 → 2026-12-28 10:00。确认后才会生效。');
  assert.equal(parts.parsed, true);
  assert.equal(parts.orderLabel, null);
  assert.equal(parts.oldPart?.time, '2026-12-27 09:00');
  assert.equal(parts.newPart?.time, '2026-12-28 10:00');
});

test('falls back to raw text when the summary shape is unexpected', () => {
  const parts = parseConfirmationSummary('请客户核对改约信息后确认。');
  assert.equal(parts.parsed, false);
  assert.equal(parts.orderLabel, null);
  assert.equal(parts.oldPart, null);
  assert.equal(parts.raw, '请客户核对改约信息后确认。');
});
