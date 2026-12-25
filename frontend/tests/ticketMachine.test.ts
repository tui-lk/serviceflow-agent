import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canTransitionTicketStatus,
  getAllowedNextStatuses,
  getTicketActionState,
} from '../src/utils/ticketMachine.ts';

test('ticket status transitions follow backend state machine', () => {
  assert.deepEqual(getAllowedNextStatuses('OPEN'), ['IN_PROGRESS', 'RESOLVED', 'CLOSED']);
  assert.deepEqual(getAllowedNextStatuses('IN_PROGRESS'), ['RESOLVED', 'CLOSED']);
  assert.deepEqual(getAllowedNextStatuses('RESOLVED'), ['IN_PROGRESS', 'CLOSED']);
  assert.deepEqual(getAllowedNextStatuses('CLOSED'), []);

  assert.equal(canTransitionTicketStatus('OPEN', 'IN_PROGRESS'), true);
  assert.equal(canTransitionTicketStatus('RESOLVED', 'IN_PROGRESS'), true);
  assert.equal(canTransitionTicketStatus('IN_PROGRESS', 'OPEN'), false);
  assert.equal(canTransitionTicketStatus('CLOSED', 'OPEN'), false);
  assert.equal(canTransitionTicketStatus('CLOSED', 'IN_PROGRESS'), false);
});

test('agent cannot change status before claiming ticket', () => {
  const state = getTicketActionState({ status: 'OPEN', assigneeId: null }, 3, true);
  assert.equal(state.canClaim, true);
  assert.equal(state.canChangeStatus, false);
  assert.equal(state.canAddNote, true);
});

test('claimed agent can change status and add note while not closed', () => {
  const state = getTicketActionState({ status: 'IN_PROGRESS', assigneeId: 3 }, 3, true);
  assert.equal(state.canClaim, false);
  assert.equal(state.canChangeStatus, true);
  assert.equal(state.canAddNote, true);
  assert.deepEqual(state.allowedNextStatuses, ['RESOLVED', 'CLOSED']);
});

test('another agent cannot claim or change status on assigned ticket', () => {
  const state = getTicketActionState({ status: 'IN_PROGRESS', assigneeId: 9 }, 3, true);
  assert.equal(state.canClaim, false);
  assert.equal(state.canChangeStatus, false);
});

test('closed ticket disables claim, note, and status changes', () => {
  const state = getTicketActionState({ status: 'CLOSED', assigneeId: 3 }, 3, true);
  assert.equal(state.canClaim, false);
  assert.equal(state.canAddNote, false);
  assert.equal(state.canChangeStatus, false);
  assert.deepEqual(state.allowedNextStatuses, []);
});

test('customer has read-only ticket action state', () => {
  const state = getTicketActionState({ status: 'OPEN', assigneeId: null }, 1, false);
  assert.equal(state.canClaim, false);
  assert.equal(state.canAddNote, false);
  assert.equal(state.canChangeStatus, false);
});
