'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { app } = require('../server');

test('the public status exposes the exact provider key used by MEGA model options', async t => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const response = await fetch('http://127.0.0.1:' + server.address().port + '/');
  const status = await response.json();
  assert.equal(response.ok, true);
  assert.equal(typeof status.providers?.mega, 'boolean');
  assert.equal(status.providers.mega, status.aiConfigured);
  assert.equal(status.textInference?.available, status.providers.mega);
  if (!status.providers.mega) {
    assert.equal(status.textInference.reasonCode, 'TEXT_INFERENCE_NOT_CONFIGURED');
    assert.match(status.textInference.requiredConfiguration, /GEMINI_API_KEY/);
  }
});


test('MEGA v10.3.2 plugin hello registers the automatic Studio capture feature before web connect', async t => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (path, payload) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return { response, data: await response.json() };
  };
  const code = String(10000 + crypto.randomInt(0, 90000));
  const registered = await post('/register', { code });
  assert.equal(registered.response.status, 200);
  const invalidVersion = await post('/plugin/hello', {
    code, pluginVersion: '10.3', capabilities: [], features: ['STUDIO_SCREEN_CAPTURE']
  });
  assert.equal(invalidVersion.response.status, 400);
  const hello = await post('/plugin/hello', {
    code, pluginVersion: '10.3.2', capabilities: ['CREATE_PART'],
    features: ['STUDIO_SCREEN_CAPTURE', 'ACTION_RESULT_MEMORY']
  });
  assert.equal(hello.response.status, 200);
  assert.equal(hello.data.featuresReceived, 2);
  const connected = await post('/connect', { code });
  assert.equal(connected.data.plugin.version, '10.3.2');
  assert.equal(connected.data.plugin.features.includes('STUDIO_SCREEN_CAPTURE'), true);
  const capture = await post('/capture/request', {
    code, clientId: 'mega-capture-handshake-client', requestId: 'mega_capture_handshake_01'
  });
  assert.equal(capture.response.status, 200);
  assert.equal(capture.data.requested, true);
});


test('Studio capture relay requires the feature, verifies owner, and serves only the latest PNG temporarily', async t => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (path, payload) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { response, data: await response.json() };
  };

  const code = String(10000 + crypto.randomInt(0, 90000));
  const clientId = 'capture-test-client-0123456789';
  const requestId = 'capture_request_001';

  const registered = await post('/register', { code });
  assert.equal(registered.response.status, 200);

  const connected = await post('/connect', { code });
  assert.equal(connected.data.connected, true);

  const unsupported = await post('/capture/request', { code, clientId, requestId });
  assert.equal(unsupported.response.status, 409);

  const announced = await post('/connect', {
    code,
    pluginVersion: '10.3.1',
    capabilities: [],
    features: ['STUDIO_SCREEN_CAPTURE'],
  });
  assert.equal(announced.data.plugin.features.includes('STUDIO_SCREEN_CAPTURE'), true);

  const requested = await post('/capture/request', { code, clientId, requestId });
  assert.equal(requested.data.requested, true);

  const polledResponse = await fetch(base + '/capture/poll/' + code);
  const polled = await polledResponse.json();
  assert.equal(polled.capture.requestId, requestId);

  const png = Buffer.alloc(1200, 7);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  const imageBase64 = png.toString('base64');
  const uploaded = await post('/capture', { code, requestId, imageBase64 });
  assert.equal(uploaded.data.received, true);

  const latestResponse = await fetch(base + '/capture/latest/' + code + '?clientId=' + clientId);
  const latest = await latestResponse.json();
  assert.equal(latest.capture.mimeType, 'image/png');
  assert.equal(latest.capture.imageBase64, imageBase64);

  const deniedResponse = await fetch(base + '/capture/latest/' + code + '?clientId=other-profile-id-123456');
  assert.equal(deniedResponse.status, 403);

  const unchangedResponse = await fetch(base + '/capture/latest/' + code + '?clientId=' + clientId + '&since=' + (Date.now() + 1000));
  const unchanged = await unchangedResponse.json();
  assert.equal(unchanged.capture, null);
});


test('MEGA answers a simple greeting instantly without text inference configured', async t => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const base = 'http://127.0.0.1:' + server.address().port;
  const code = String(10000 + crypto.randomInt(0, 90000));
  const clientId = 'mega-instant-chat-client-0123';
  const post = async (path, payload) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return { response, data: await response.json() };
  };

  const registered = await post('/register', { code });
  assert.equal(registered.response.status, 200);
  const connected = await post('/connect', { code });
  assert.equal(connected.data.connected, true);

  const result = await post('/chat', {
    code,
    clientId,
    model: 'mega-lite',
    message: 'Hola'
  });
  assert.equal(result.response.status, 200);
  assert.equal(result.data.ok, true);
  assert.equal(result.data.providerUsed, 'mega-local-chat');
  assert.equal(result.data.planCount, 0);
  assert.equal(result.data.action, null);
  assert.match(result.data.reply, /Hola/i);
  assert.equal(result.data.modelUsed, 'MEGA Instant');
});
