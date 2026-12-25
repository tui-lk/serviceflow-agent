import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialAgentSteps,
  reduceAgentProgress,
  toolDisplayName,
} from '../src/utils/agentProgress.ts';

test('turns TOOL_STARTED and TOOL_FINISHED events into a step checklist', () => {
  let steps = createInitialAgentSteps();
  steps = reduceAgentProgress(steps, {
    type: 'TOOL_STARTED',
    message: '正在调用工具：get_order_detail',
    toolName: 'get_order_detail',
    success: null,
    durationMs: null,
  });
  assert.equal(steps.length, 2);
  assert.equal(steps[0]!.state, 'done');
  assert.equal(steps[1]!.label, '查询订单与当前预约');
  assert.equal(steps[1]!.state, 'running');

  steps = reduceAgentProgress(steps, {
    type: 'TOOL_FINISHED',
    message: '工具调用完成：get_order_detail',
    toolName: 'get_order_detail',
    success: true,
    durationMs: 321,
  });
  assert.equal(steps[1]!.state, 'done');
  assert.equal(steps[1]!.durationMs, 321);
});

test('marks a failed tool step as error and handles repeated tools sequentially', () => {
  let steps = createInitialAgentSteps();
  for (const toolName of ['list_my_orders', 'list_my_orders']) {
    steps = reduceAgentProgress(steps, {
      type: 'TOOL_STARTED',
      message: '',
      toolName,
      success: null,
      durationMs: null,
    });
  }
  assert.equal(steps.filter((step) => step.toolName === 'list_my_orders').length, 2);
  steps = reduceAgentProgress(steps, {
    type: 'TOOL_FINISHED',
    message: '',
    toolName: 'list_my_orders',
    success: false,
    durationMs: 50,
  });
  assert.equal(steps[steps.length - 1]!.state, 'error');
  assert.equal(steps[steps.length - 2]!.state, 'done');
});

test('STATUS final-answer signal closes any running step and unknown tools still get a readable label', () => {
  let steps = createInitialAgentSteps();
  steps = reduceAgentProgress(steps, {
    type: 'STATUS',
    message: '已生成最终答复。',
    toolName: null,
    success: null,
    durationMs: null,
  });
  assert.equal(steps[0]!.state, 'done');
  assert.equal(toolDisplayName('custom_tool'), '调用 custom_tool');
  assert.equal(toolDisplayName(null), '调用工具');
});
