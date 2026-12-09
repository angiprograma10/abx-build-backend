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
