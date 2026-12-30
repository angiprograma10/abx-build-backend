'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createBridgeRouter, READ_ONLY_TOOLS } = require('../agents/bridge-router');

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use('/bridge', createBridgeRouter({
    rateLimit: () => (_req, _res, next) => next(),
    validClientId: value => typeof value === 'string' && /^[a-zA-Z0-9_-]{16,80}$/.test(value) ? value : ''
  }));
  return app;
}

test('el puente solo permite las herramientas MCP de lectura autorizadas', () => {
  for (const name of [
    'list_roblox_studios', 'get_studio_state', 'script_read',
    'script_search', 'script_grep', 'get_console_output', 'screen_capture'
  ]) assert.equal(READ_ONLY_TOOLS.has(name), true);
  for (const name of ['multi_edit', 'execute_luau', 'save_place', 'close_place', 'start_stop_play']) {
    assert.equal(READ_ONLY_TOOLS.has(name), false);
  }
});

test('vinculación de un solo uso, autorización del navegador y relay seguro', async t => {
  const app = makeApp();
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const clientId = 'mega-test-client-123456';
  const clientSecret = 'a'.repeat(64);
  const headers = { 'x-mega-bridge-secret': clientSecret };
  const bridgeAuth = token => ({ authorization: 'Bearer ' + token });
  const post = (path, body, extraHeaders = {}) => fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body)
  });

  const noSecretPair = await post('/bridge/pair/start', { clientId });
  assert.equal(noSecretPair.status, 400);

  const started = await post('/bridge/pair/start', { clientId, clientSecret });
  assert.equal(started.status, 200);
  const pairing = await started.json();
  assert.equal(pairing.ok, true);
  assert.equal(pairing.pairingCode.length, 10);

  const hiddenStatus = await fetch(base + '/bridge/status?clientId=' + clientId);
  assert.equal(hiddenStatus.status, 401);

  const claimed = await post('/bridge/pair/claim', { pairingCode: pairing.pairingCode });
  assert.equal(claimed.status, 200);
  const claim = await claimed.json();
  assert.equal(claim.ok, true);
  assert.equal(typeof claim.bridgeToken, 'string');
  assert.equal(claim.connected, false);

  const secondClaim = await post('/bridge/pair/claim', { pairingCode: pairing.pairingCode });
  assert.equal(secondClaim.status, 404);

  const beforeHeartbeat = await fetch(base + '/bridge/status?clientId=' + clientId, { headers });
  assert.equal((await beforeHeartbeat.json()).connected, false);

  const heartbeat = await post('/bridge/heartbeat', {
    tools: ['list_roblox_studios', 'script_read', 'multi_edit']
  }, bridgeAuth(claim.bridgeToken));
  assert.equal(heartbeat.status, 200);
  assert.equal((await heartbeat.json()).acceptedTools, 2);

  const status = await fetch(base + '/bridge/status?clientId=' + clientId, { headers });
  const statusData = await status.json();
  assert.equal(statusData.connected, true);
  assert.deepEqual(statusData.tools.sort(), ['list_roblox_studios', 'script_read']);

  const unauthorized = await post('/bridge/command', {
    clientId, tool: 'list_roblox_studios', args: {}
  });
  assert.equal(unauthorized.status, 401);

  const unsupported = await post('/bridge/command', {
    clientId, tool: 'multi_edit', args: { studio_id: 'studio-test' }
  }, headers);
  assert.equal(unsupported.status, 400);

  const unavailableTool = await post('/bridge/command', {
    clientId, tool: 'screen_capture', args: { studio_id: 'studio-test' }
  }, headers);
  assert.equal(unavailableTool.status, 409);

  const missingStudio = await post('/bridge/command', {
    clientId, tool: 'script_read', args: {}
  }, headers);
  assert.equal(missingStudio.status, 400);

  const queued = await post('/bridge/command', {
    clientId, tool: 'script_read',
    args: { studio_id: 'studio-test', path: 'game.ServerScriptService.Main' }
  }, headers);
  assert.equal(queued.status, 200);
  const queuedData = await queued.json();

  const next = await fetch(base + '/bridge/next', { headers: bridgeAuth(claim.bridgeToken) });
  const command = (await next.json()).command;
  assert.equal(command.id, queuedData.commandId);
  assert.equal(command.tool, 'script_read');

  const inventedResult = await post('/bridge/result', {
    commandId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    result: { content: [{ type: 'text', text: 'forged' }] }
  }, bridgeAuth(claim.bridgeToken));
  assert.equal(inventedResult.status, 409);

  const resultPosted = await post('/bridge/result', {
    commandId: command.id,
    result: { content: [{ type: 'text', text: 'Script leído' }] }
  }, bridgeAuth(claim.bridgeToken));
  assert.equal(resultPosted.status, 200);

  const hiddenResult = await fetch(base + '/bridge/result/' + command.id + '?clientId=' + clientId);
  assert.equal(hiddenResult.status, 401);

  const resultRead = await fetch(
    base + '/bridge/result/' + command.id + '?clientId=' + clientId,
    { headers }
  );
  const resultData = await resultRead.json();
  assert.equal(resultData.result.content[0].text, 'Script leído');

  const disconnected = await post('/bridge/disconnect', {}, bridgeAuth(claim.bridgeToken));
  assert.equal(disconnected.status, 200);
  const finalStatus = await fetch(base + '/bridge/status?clientId=' + clientId, { headers });
  assert.equal((await finalStatus.json()).connected, false);
});
