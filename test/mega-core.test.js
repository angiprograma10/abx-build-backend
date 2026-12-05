'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detectJumpRewardRequest, buildOfflineResponse } = require('../mega-core');

test('detects an exact reward per normal jump', () => {
  assert.deepEqual(detectJumpRewardRequest('Cada salto que dé me da 5 coins'), {
    event: 'jump', amount: 5, currencyName: 'Coins'
  });
});

test('does not invent a reward amount', () => {
  assert.equal(detectJumpRewardRequest('Cada salto me da monedas'), null);
});

test('does not activate for unrelated coin requests', () => {
  assert.equal(detectJumpRewardRequest('Crea una tienda que venda 5 coins'), null);
});

test('creates a server-side script without changing jump physics', () => {
  const result = buildOfflineResponse('Cada salto que dé me da 5 coins');
  assert.ok(result);
  assert.equal(result.actions.length, 1);
  assert.equal(result.actions[0].type, 'CREATE_SCRIPT');
  assert.equal(result.actions[0].location, 'ServerScriptService');
  assert.match(result.actions[0].source, /HumanoidStateType\\.Jumping/);
  assert.match(result.actions[0].source, /REWARD_PER_JUMP = 5/);
  assert.match(result.actions[0].source, /StateChanged/);
  assert.doesNotMatch(result.actions[0].source, /Trampoline|BodyVelocity|JumpPower\\s*=/i);
});

test('unsupported requests stay unsupported instead of returning a fake plan', () => {
  assert.equal(buildOfflineResponse('Construye una ciudad futurista'), null);
});
