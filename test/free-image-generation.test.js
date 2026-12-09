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

test('free FLUX uses the ZeroGPU queue and retrieves the generated image', async () => {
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
    if (String(url).endsWith('/config')) {
      return new Response(JSON.stringify({
        dependencies: [{ id: 17, api_name: '/infer' }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).endsWith('/gradio_api/queue/join')) {
      const body = JSON.parse(options.body);
      assert.equal(body.fn_index, 17);
      assert.equal(body.data[3], 1024);
      assert.equal(body.data[4], 1024);
      assert.equal(body.data[5], 4);
      return new Response(JSON.stringify({ event_id: 'test-event' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (String(url).includes('/gradio_api/queue/data')) {
      const payload = {
        msg: 'process_completed',
        output: {
          data: [{
            url: DEFAULT_SPACE_URL + '/gradio_api/file=tmp/test.png',
            mime_type: 'image/png'
          }, 123]
        },
        success: true
      };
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
    assert.equal(calls.filter(item => item.url.endsWith('/config')).length, 1);
    assert.equal(calls.filter(item => item.url.endsWith('/gradio_api/queue/join')).length, 1);
    assert.equal(calls.some(item => item.options.headers?.Authorization === 'Bearer test-hf-secret'), true);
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
