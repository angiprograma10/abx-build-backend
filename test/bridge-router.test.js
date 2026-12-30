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

test('el puente inicial solo expone herramientas MCP de lectura', () => {
  assert.equal(READ_ONLY_TOOLS.has('list_roblox_studios'), true);
  assert.equal(READ_ONLY_TOOLS.has('script_read'), true);
  assert.equal(READ_ONLY_TOOLS.has('screen_capture'), true);
  assert.equal(READ_ONLY_TOOLS.has('multi_edit'), false);
  assert.equal(READ_ONLY_TOOLS.has('execute_luau'), false);
  assert.equal(READ_ONLY_TOOLS.has('save_place'), false);
  assert.equal(READ_ONLY_TOOLS.has('close_place'), false);
});

test('vinculación de un solo uso, autenticación y relay de consulta', async t => {
  const app = makeApp();
  const server = await new Promise(resolve => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const clientId = 'mega-test-client-123456';
  const post = (path, body, headers = {}) => fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });

  const started = await post('/bridge/pair/start', { clientId });
  assert.equal(started.status, 200);
  const pairing = await started.json();
  assert.equal(pairing.ok, true);
  assert.equal(pairing.pairingCode.length, 10);

  const claimed = await post('/bridge/pair/claim', { pairingCode: pairing.pairingCode });
  assert.equal(claimed.status, 200);
  const claim = await claimed.json();
  assert.equal(claim.ok, true);
  assert.equal(typeof claim.bridgeToken, 'string');

  const secondClaim = await post('/bridge/pair/claim', { pairingCode: pairing.pairingCode });
  assert.equal(secondClaim.status, 404);

  const auth = { authorization: 'Bearer ' + claim.bridgeToken };
  const heartbeat = await post('/bridge/heartbeat', { tools: ['list_roblox_studios', 'multi_edit'] }, auth);
  assert.equal(heartbeat.status, 200);
  assert.equal((await heartbeat.json()).acceptedTools, 1);

  const rejected = await post('/bridge/command', {
    clientId, tool: 'execute_luau', args: { studio_id: 'studio-test', code: 'print(1)' }
  });
  assert.equal(rejected.status, 400);

  const queued = await post('/bridge/command', {
    clientId, tool: 'list_roblox_studios', args: {}
  });
  assert.equal(queued.status, 200);
  const queuedData = await queued.json();

  const next = await fetch(base + '/bridge/next', { headers: auth });
  const command = (await next.json()).command;
  assert.equal(command.id, queuedData.commandId);
  assert.equal(command.tool, 'list_roblox_studios');

  const resultPosted = await post('/bridge/result', {
    commandId: command.id, result: { content: [{ type: 'text', text: 'Studio online' }] }
  }, auth);
  assert.equal(resultPosted.status, 200);

  const resultRead = await fetch(base + '/bridge/result/' + command.id + '?clientId=' + clientId);
  const resultData = await resultRead.json();
  assert.equal(resultData.result.content[0].text, 'Studio online');
});
