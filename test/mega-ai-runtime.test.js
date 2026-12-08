'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getBootstrapModelCandidates } = require('../mega-ai');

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
