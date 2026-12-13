'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getFreeImageStatus,
  generateFreeImage,
  SPACE_MODEL_ID,
  DEFAULT_SPACE_URL
} = require('../free-image-generation');

test('free FLUX status advertises the free daily quota without exposing the token', () => {
  const previous = process.env.HF_TOKEN;
  process.env.HF_TOKEN = 'test-hf-secret';
  try {
    const status = getFreeImageStatus();
    assert.equal(status.configured, true);
    assert.equal(status.provider, 'huggingface-zerogpu');
    assert.equal(status.model, SPACE_MODEL_ID);
    assert.equal(status.dailyGpuQuotaMinutes, 5);
    assert.equal(status.paidFallback, false);
    assert.equal(JSON.stringify(status).includes('test-hf-secret'), false);
  } finally {
    if (previous === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previous;
  }
});

test('free FLUX fails closed when no Hugging Face token is configured', async () => {
  const previous = process.env.HF_TOKEN;
  const previousLegacy = process.env.HUGGINGFACEHUB_API_TOKEN;
  const oldFetch = global.fetch;
  delete process.env.HF_TOKEN;
  delete process.env.HUGGINGFACEHUB_API_TOKEN;
  let calls = 0;
  global.fetch = async () => { calls += 1; throw new Error('unexpected network call'); };
  try {
    await assert.rejects(
      generateFreeImage({ prompt: 'a Roblox tree' }),
      error => error.code === 'MEGA_HF_FLUX_AUTH_REQUIRED'
    );
    assert.equal(calls, 0);
  } finally {
    global.fetch = oldFetch;
    if (previous === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previous;
    if (previousLegacy === undefined) delete process.env.HUGGINGFACEHUB_API_TOKEN;
    else process.env.HUGGINGFACEHUB_API_TOKEN = previousLegacy;
  }
});

test('free FLUX uses the current Gradio call API and retrieves the generated image', async () => {
  const previous = process.env.HF_TOKEN;
  const previousLegacy = process.env.HUGGINGFACEHUB_API_TOKEN;
  const previousUrl = process.env.MEGA_FREE_IMAGE_SPACE_URL;
  const oldFetch = global.fetch;
  process.env.HF_TOKEN = 'test-hf-secret';
  delete process.env.HUGGINGFACEHUB_API_TOKEN;
  process.env.MEGA_FREE_IMAGE_SPACE_URL = DEFAULT_SPACE_URL;
  const imageBytes = Buffer.from('fake-flux-png-image-data');
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/gradio_api/call/infer')) {
      const body = JSON.parse(options.body);
      assert.equal(options.method, 'POST');
      assert.equal(body.data[0], 'a stylized Roblox tree');
      assert.equal(body.data[1], 123);
      assert.equal(body.data[3], 1024);
      assert.equal(body.data[4], 1024);
      assert.equal(body.data[5], 4);
      return new Response(JSON.stringify({ event_id: 'test-event' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (String(url).endsWith('/gradio_api/call/infer/test-event')) {
      assert.equal(options.method, 'GET');
      const payload = [{
        url: DEFAULT_SPACE_URL + '/gradio_api/file=tmp/test.png',
        mime_type: 'image/png'
      }];
      return new Response('event: complete\ndata: ' + JSON.stringify(payload) + '\n\n', {
        status: 200, headers: { 'Content-Type': 'text/event-stream' }
      });
    }
    if (String(url).includes('/gradio_api/file=')) {
      return new Response(imageBytes, {
        status: 200, headers: { 'Content-Type': 'image/png' }
      });
    }
    throw new Error('Unexpected URL: ' + String(url));
  };

  try {
    const result = await generateFreeImage({ prompt: 'a stylized Roblox tree', seed: 123 });
    assert.equal(result.provider, 'huggingface-zerogpu');
    assert.equal(result.model, SPACE_MODEL_ID);
    assert.equal(result.mimeType, 'image/png');
    assert.equal(result.imageBase64, imageBytes.toString('base64'));
    assert.equal(calls.filter(item => item.url.endsWith('/gradio_api/call/infer')).length, 1);
    assert.equal(calls.some(item => item.url.endsWith('/config')), false);
    assert.equal(calls.some(item => item.url.includes('/gradio_api/queue/join')), false);
    assert.equal(calls.every(item => item.options.headers?.Authorization === 'Bearer test-hf-secret'), true);
    assert.equal(calls.every(item => item.options.headers?.['X-HF-Authorization'] === 'Bearer test-hf-secret'), true);
  } finally {
    global.fetch = oldFetch;
    if (previous === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previous;
    if (previousLegacy === undefined) delete process.env.HUGGINGFACEHUB_API_TOKEN;
    else process.env.HUGGINGFACEHUB_API_TOKEN = previousLegacy;
    if (previousUrl === undefined) delete process.env.MEGA_FREE_IMAGE_SPACE_URL;
    else process.env.MEGA_FREE_IMAGE_SPACE_URL = previousUrl;
  }
});

test('free FLUX reports the actual ZeroGPU SSE error and handles CRLF event boundaries', async () => {
  const previous = process.env.HF_TOKEN;
  const oldFetch = global.fetch;
  process.env.HF_TOKEN = 'test-hf-secret';
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/gradio_api/call/infer')) {
      return new Response(JSON.stringify({ event_id: 'quota-event' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (String(url).endsWith('/gradio_api/call/infer/quota-event')) {
      assert.equal(options.headers?.['X-HF-Authorization'], 'Bearer test-hf-secret');
      return new Response('event: error\r\ndata: {"error":"ZeroGPU daily quota exceeded"}\r\n\r\n', {
        status: 200, headers: { 'Content-Type': 'text/event-stream' }
      });
    }
    throw new Error('Unexpected URL: ' + String(url));
  };
  try {
    await assert.rejects(
      generateFreeImage({ prompt: 'a stylized Roblox stadium' }),
      error => {
        assert.equal(error.code, 'MEGA_HF_FLUX_QUOTA');
        assert.equal(error.phase, 'call-result');
        assert.match(error.message, /ZeroGPU daily quota exceeded/);
        return true;
      }
    );
  } finally {
    global.fetch = oldFetch;
    if (previous === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previous;
  }
});

test('free FLUX distinguishes a temporary Space capacity error from a generic inference failure', async () => {
  const previous = process.env.HF_TOKEN;
  const oldFetch = global.fetch;
  process.env.HF_TOKEN = 'test-hf-secret';
  global.fetch = async url => {
    if (String(url).endsWith('/gradio_api/call/infer')) {
      return new Response(JSON.stringify({ event_id: 'busy-event' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (String(url).endsWith('/gradio_api/call/infer/busy-event')) {
      return new Response('event: error\ndata: "Space is busy; retry later"\n\n', {
        status: 200, headers: { 'Content-Type': 'text/event-stream' }
      });
    }
    throw new Error('Unexpected URL: ' + String(url));
  };
  try {
    await assert.rejects(
      generateFreeImage({ prompt: 'a Roblox tree' }),
      error => error.code === 'MEGA_HF_FLUX_QUEUE'
    );
  } finally {
    global.fetch = oldFetch;
    if (previous === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previous;
  }
});

test('free FLUX quota exhaustion is surfaced and does not try a paid provider', async () => {
  const previous = process.env.HF_TOKEN;
  const oldFetch = global.fetch;
  process.env.HF_TOKEN = 'test-hf-secret';
  let calls = 0;
  global.fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ error: 'ZeroGPU quota exceeded' }), {
      status: 429, headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    await assert.rejects(
      generateFreeImage({ prompt: 'a Roblox building' }),
      error => error.code === 'MEGA_HF_FLUX_QUOTA'
    );
    assert.equal(calls, 1);
  } finally {
    global.fetch = oldFetch;
    if (previous === undefined) delete process.env.HF_TOKEN;
    else process.env.HF_TOKEN = previous;
  }
});
