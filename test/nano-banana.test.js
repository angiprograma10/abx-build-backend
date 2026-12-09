'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isNanoBananaEnabled,
  getNanoBananaStatus,
  generateNanoBananaImage
} = require('../nano-banana');

test('Nano Banana stays disabled unless explicitly enabled', () => {
  const previous = process.env.MEGA_NANO_BANANA_ENABLED;
  delete process.env.MEGA_NANO_BANANA_ENABLED;
  assert.equal(isNanoBananaEnabled(), false);
  if (previous === undefined) delete process.env.MEGA_NANO_BANANA_ENABLED;
  else process.env.MEGA_NANO_BANANA_ENABLED = previous;
});

test('Nano Banana status never exposes API credentials', () => {
  const previousEnabled = process.env.MEGA_NANO_BANANA_ENABLED;
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.MEGA_NANO_BANANA_ENABLED = 'true';
  process.env.GEMINI_API_KEY = 'test-secret-do-not-return';
  const status = getNanoBananaStatus();
  assert.equal(status.enabled, true);
  assert.equal(status.configured, true);
  assert.equal(JSON.stringify(status).includes('test-secret-do-not-return'), false);
  if (previousEnabled === undefined) delete process.env.MEGA_NANO_BANANA_ENABLED;
  else process.env.MEGA_NANO_BANANA_ENABLED = previousEnabled;
  if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = previousKey;
});

test('disabled Nano Banana rejects before making a provider request', async () => {
  const previous = process.env.MEGA_NANO_BANANA_ENABLED;
  delete process.env.MEGA_NANO_BANANA_ENABLED;
  await assert.rejects(
    generateNanoBananaImage({ apiKey: 'not-used', prompt: 'test' }),
    error => error.code === 'MEGA_NANO_BANANA_DISABLED'
  );
  if (previous === undefined) delete process.env.MEGA_NANO_BANANA_ENABLED;
  else process.env.MEGA_NANO_BANANA_ENABLED = previous;
});


test('Nano Banana parses a valid generated image response', async () => {
  const previousEnabled = process.env.MEGA_NANO_BANANA_ENABLED;
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.MEGA_NANO_BANANA_MODEL;
  const previousFetch = global.fetch;
  process.env.MEGA_NANO_BANANA_ENABLED = 'true';
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.MEGA_NANO_BANANA_MODEL = 'gemini-3.1-flash-lite-image';
  const fakeImage = Buffer.from('x'.repeat(1800)).toString('base64');
  global.fetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: 'generated' }, { inlineData: { mimeType: 'image/png', data: fakeImage } }] } }]
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    const result = await generateNanoBananaImage({ apiKey: 'test-key', prompt: 'test image' });
    assert.equal(result.mimeType, 'image/png');
    assert.equal(result.imageBase64, fakeImage);
    assert.equal(result.model, 'gemini-3.1-flash-lite-image');
  } finally {
    global.fetch = previousFetch;
    if (previousEnabled === undefined) delete process.env.MEGA_NANO_BANANA_ENABLED;
    else process.env.MEGA_NANO_BANANA_ENABLED = previousEnabled;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.MEGA_NANO_BANANA_MODEL;
    else process.env.MEGA_NANO_BANANA_MODEL = previousModel;
  }
});
