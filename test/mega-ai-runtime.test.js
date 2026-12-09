'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getBootstrapModelCandidates, normalizeTierHistory, getConfiguredQaPasses, generateMegaResponse, generateMegaDesignOptions } = require('../mega-ai');

test('MEGA bootstrap candidates stay inside the free Gemini allowlist', () => {
  const keys = ['MEGA_LITE_3_5_MODEL', 'MEGA_BOOTSTRAP_MODEL', 'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.MEGA_LITE_3_5_MODEL = 'gemini-3.8-flash';
    process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.8-flash';
    process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.8-flash;gemini-3.6-flash;gemini-pro-unknown';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    const result = getBootstrapModelCandidates('mega-lite-3-5');
    assert.deepEqual(result.models, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
    assert.ok(result.models.every(model => ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].includes(model)));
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
    assert.equal(result.models[0], 'gemini-4-hydrogen');
    assert.deepEqual(result.models, ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite']);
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
    assert.ok(result.models.includes('gemini-3.8-flash'));
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});



test('Lite and Lite 2.0 receive bounded history while higher tiers retain the full history', () => {
  const history = Array.from({ length: 14 }, (_, index) => ({
    role: index % 2 ? 'model' : 'user',
    parts: [{ text: 'mensaje-' + index + ' ' + 'x'.repeat(5000) }]
  }));
  const lite = normalizeTierHistory(history, 'mega-lite');
  const lite2 = normalizeTierHistory(history, 'mega-lite-2');
  const other = normalizeTierHistory(history, 'mega-lite-3-5');
  assert.ok(lite.length <= 7);
  assert.ok(lite2.length <= 9);
  assert.ok(lite.every(item => item.content.length <= 2200));
  assert.ok(lite2.every(item => item.content.length <= 2800));
  assert.equal(other.length, 12);
  assert.ok(other.every(item => item.content.length === 4000));
});

test('Lite skips redundant model QA for safe single-specialist tasks but keeps it for high-impact work', () => {
  const tier = { id: 'mega-lite', qaPasses: 1 };
  assert.equal(getConfiguredQaPasses({ fastSpecialist: 'mega-build', tier, message: 'Crear un árbol decorativo.' }), 0);
  assert.equal(getConfiguredQaPasses({ fastSpecialist: 'mega-scripting', tier, message: 'Dar monedas al comprar.' }), 1);
  assert.equal(getConfiguredQaPasses({ fastSpecialist: 'mega-scripting', tier, message: 'Guardar datos con DataStore.' }), 1);
});

test('Lite 2.0 keeps one complete review and does not repeat the old second audit', () => {
  const tier = { id: 'mega-lite-2', qaPasses: 1 };
  assert.equal(getConfiguredQaPasses({ fastSpecialist: 'mega-ui', tier, message: 'Crear un menú.' }), 1);
  assert.equal(getConfiguredQaPasses({ newGameCreation: true, tier }), 1);
  assert.equal(getConfiguredQaPasses({ integratedProgression: true, tier }), 1);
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
        assert.equal(error.causeCode, 'ECONNRESET');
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


test('generates the three MEGA visual proposals without an undefined system instruction', async () => {
  const keys = [
    'MEGA_INFERENCE_URL',
    'MEGA_INFERENCE_MODE',
    'MEGA_INFERENCE_PROTOCOL',
    'MEGA_HF_ALLOW_PAID',
    'MEGA_BOOTSTRAP_MODEL',
    'MEGA_BOOTSTRAP_FALLBACK_MODELS',
    'MEGA_NANO_BANANA_ENABLED',
    'MEGA_NANO_BANANA_MODEL',
    'GEMINI_API_KEY'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
  process.env.MEGA_INFERENCE_PROTOCOL = 'openai-compatible';
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = '';
  process.env.MEGA_NANO_BANANA_ENABLED = 'true';
  process.env.MEGA_NANO_BANANA_MODEL = 'gemini-3.1-flash-lite-image';
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.MEGA_HF_ALLOW_PAID;

  const expected = {
    reply: 'Elige una dirección visual.',
    actions: [],
    designOptions: [
      { id: 'option-1', title: 'Minimalista', style: 'Moderno', description: 'Composición limpia', palette: ['#112233','#445566','#778899'], preview: 'structure' },
      { id: 'option-2', title: 'Natural', style: 'Orgánico', description: 'Materiales naturales', palette: ['#223344','#556677','#8899AA'], preview: 'environment' },
      { id: 'option-3', title: 'Futurista', style: 'Tecnológico', description: 'Formas geométricas', palette: ['#334455','#667788','#99AABB'], preview: 'ui' }
    ]
  };
  let capturedRequest = null;
  let generatedImages = 0;
  const fakeImage = Buffer.from('nano-banana-test-image'.repeat(120)).toString('base64');
  global.fetch = async (url, options) => {
    if (String(url).includes('gemini-3.1-flash-lite-image')) {
      generatedImages += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: fakeImage } }] } }]
        })
      };
    }
    capturedRequest = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(expected) }] } }]
      })
    };
  };

  try {
    const result = await generateMegaDesignOptions({
      selectedModel: 'mega-lite',
      message: 'Diseña una interfaz visual para Roblox.',
      history: [],
      signal: undefined
    });
    assert.equal(result.designOptions.length, 3);
    assert.equal(result.designOptions[0].title, 'Minimalista');
    assert.equal(generatedImages, 3);
    assert.equal(result.imageProvider, 'google-nano-banana');
    assert.equal(result.designOptions[0].imageBase64, fakeImage);
    assert.ok(capturedRequest);
    assert.match(capturedRequest.systemInstruction.parts[0].text, /MEGA PROFESSIONAL QUALITY ENGINE|ESTÁNDAR PROFESIONAL OBLIGATORIO/);
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
