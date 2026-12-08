'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getBootstrapModelCandidates, generateMegaResponse } = require('../mega-ai');

test('MEGA bootstrap candidates stay inside the free Gemini allowlist', () => {
  const keys = ['MEGA_LITE_3_5_MODEL', 'MEGA_BOOTSTRAP_MODEL', 'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.MEGA_LITE_3_5_MODEL = 'gemini-3.8-flash';
    process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.8-flash';
    process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.8-flash;gemini-3.6-flash;gemini-pro-unknown';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    const result = getBootstrapModelCandidates('mega-lite-3-5');
    assert.deepEqual(result.models, ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite']);
    assert.ok(result.models.every(model => ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].includes(model)));
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('MEGA bootstrap uses its safe default when no model is configured', () => {
  const keys = ['MEGA_LITE_MODEL', 'MEGA_BOOTSTRAP_MODEL', 'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    const result = getBootstrapModelCandidates('mega-lite');
    assert.equal(result.models[0], 'gemini-3.5-flash-lite');
    assert.deepEqual(result.models, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash']);
    assert.ok(result.models.every(model => !model.includes('3.8')));
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('a specialist-specific free Gemini model takes precedence over the global default', () => {
  const keys = ['MEGA_BUILD_MODEL', 'MEGA_BOOTSTRAP_MODEL', 'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.MEGA_BUILD_MODEL = 'gemini-3.5-flash-lite';
    process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
    process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.1-flash-lite';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    const result = getBootstrapModelCandidates('mega-lite-2', process.env.MEGA_BUILD_MODEL);
    assert.equal(result.models[0], 'gemini-3.5-flash-lite');
    assert.ok(result.models.every(model => !model.includes('3.8')));
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});


test('classifies a failed Gradio Space result connection instead of leaking an unclassified fetch error', async () => {
  const keys = [
    'MEGA_INFERENCE_URL',
    'MEGA_INFERENCE_PROTOCOL',
    'MEGA_INFERENCE_MODE',
    'MEGA_ALLOW_GEMINI_FALLBACK',
    'MEGA_MODEL_ID',
    'GEMINI_API_KEY'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_URL = 'https://example.hf.space';
  process.env.MEGA_INFERENCE_PROTOCOL = 'gradio-space';
  process.env.MEGA_INFERENCE_MODE = 'custom';
  process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'false';
  process.env.MEGA_MODEL_ID = 'mega-test-model';
  delete process.env.GEMINI_API_KEY;

  let calls = 0;
  global.fetch = async () => {
    calls++;
    if (calls === 1) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ event_id: 'test-event-1' })
      };
    }
    throw Object.assign(new TypeError('simulated connection reset'), {
      cause: Object.assign(new Error('socket reset'), { code: 'ECONNRESET' })
    });
  };

  try {
    await assert.rejects(
      () => generateMegaResponse({
        selectedModel: 'mega-lite',
        message: 'Diseña un panel de interfaz sencillo.',
        history: [],
        buildMode: 'standard',
        systemInstruction: 'Test',
        signal: undefined
      }),
      error => {
        assert.equal(error.code, 'MEGA_CONNECTION_FAILED');
        assert.equal(error.phase, 'gradio-result');
        assert.equal(error.cause?.code, 'ECONNRESET');
        return true;
      }
    );
    assert.equal(calls, 2, 'the test should reach the final-result request');
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
