import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createHttpApiError,
  mapApiErrorToFriendly,
  ServiceFlowApiError,
} from '../src/api/errors.ts';

test('maps MODEL_NOT_CONFIGURED (503) to friendly message', () => {
  const err = createHttpApiError('POST', 503, {
    status: 503,
    code: 'MODEL_NOT_CONFIGURED',
    message: 'DeepSeek key missing',
  });
  const mapped = mapApiErrorToFriendly(err);
  assert.match(mapped.title, /未配置大模型 Key/);
  assert.equal(mapped.shouldRefreshFirst, true);
  assert.equal(mapped.canDirectRetry, false);
});

test('maps AGENT_EXECUTION_FAILED (502) to refresh-first without direct POST retry', () => {
  const err = createHttpApiError('POST', 502, {
    status: 502,
    code: 'AGENT_EXECUTION_FAILED',
    message: 'timeout',
  });
  const mapped = mapApiErrorToFriendly(err);
  assert.match(mapped.title, /Agent 执行失败/);
  assert.equal(mapped.shouldRefreshFirst, true);
  assert.equal(mapped.canDirectRetry, false);
});

test('maps 409 confirmation conflict to refresh-first', () => {
  const err = createHttpApiError('POST', 409, {
    status: 409,
    code: 'CONFIRMATION_EXPIRED',
    message: 'Confirmation expired',
  });
  const mapped = mapApiErrorToFriendly(err);
  assert.match(mapped.title, /已过期/);
  assert.equal(mapped.shouldRefreshFirst, true);
  assert.equal(mapped.canDirectRetry, false);
});

test('maps SLOT_EXPIRED (409) to a refresh-first, plain-language message', () => {
  const err = createHttpApiError('POST', 409, {
    status: 409,
    code: 'SLOT_EXPIRED',
    message: 'The requested slot has already started or passed',
  });
  const mapped = mapApiErrorToFriendly(err);
  assert.match(mapped.title, /时段已过期/);
  assert.match(mapped.detail, /请刷新可用时段/);
  assert.equal(mapped.shouldRefreshFirst, true);
  assert.equal(mapped.canDirectRetry, false);
});

test('GET timeout allows direct retry while POST timeout requires refresh first', () => {
  const getTimeout = new ServiceFlowApiError({
    status: 0,
    code: 'TIMEOUT',
    message: 'timeout',
    kind: 'TIMEOUT',
    method: 'GET',
  });
  const postTimeout = new ServiceFlowApiError({
    status: 0,
    code: 'TIMEOUT',
    message: 'timeout',
    kind: 'TIMEOUT',
    method: 'POST',
  });

  assert.equal(mapApiErrorToFriendly(getTimeout).canDirectRetry, true);
  assert.equal(mapApiErrorToFriendly(getTimeout).shouldRefreshFirst, false);

  assert.equal(mapApiErrorToFriendly(postTimeout).canDirectRetry, false);
  assert.equal(mapApiErrorToFriendly(postTimeout).shouldRefreshFirst, true);
});
