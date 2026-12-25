import assert from 'node:assert/strict';
import test from 'node:test';
import type { PendingConfirmationView } from '../src/types/api.ts';
import { evaluateConfirmationEligibility } from '../src/utils/confirmation.ts';

function makeConfirmation(overrides: Partial<PendingConfirmationView> = {}): PendingConfirmationView {
  return {
    id: 'conf-123',
    orderId: 1001,
    newSlotId: 5004,
    status: 'PENDING',
    summary: '将订单 1001 改约到时段 5004',
    expiresAt: '2099-01-01T12:00:00',
    expired: false,
    ...overrides,
  };
}

test('allows confirmation only when PENDING and not expired', () => {
  const result = evaluateConfirmationEligibility(makeConfirmation(), Date.parse('2026-12-25T12:00:00'));
  assert.equal(result.canConfirm, true);
});

test('blocks confirmation when missing, non-PENDING, or expired', () => {
  assert.equal(evaluateConfirmationEligibility(null).canConfirm, false);
  assert.equal(evaluateConfirmationEligibility(makeConfirmation({ status: 'CONFIRMED' })).canConfirm, false);
  assert.equal(evaluateConfirmationEligibility(makeConfirmation({ status: 'CONSUMED' })).canConfirm, false);
  assert.equal(evaluateConfirmationEligibility(makeConfirmation({ status: 'EXPIRED' })).canConfirm, false);
  assert.equal(evaluateConfirmationEligibility(makeConfirmation({ expired: true })).canConfirm, false);

  const pastExpiry = evaluateConfirmationEligibility(
    makeConfirmation({ expiresAt: '2026-01-01T00:00:00' }),
    Date.parse('2026-12-25T12:00:00'),
  );
  assert.equal(pastExpiry.canConfirm, false);
});
