'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getBootstrapModelCandidates, getMegaStatus, normalizeTierHistory, getConfiguredQaPasses, generateMegaResponse, generateMegaDesignOptions, getInstantChatReply, isConversationalRequest, normalizeQuickChatHistory, extractOpenAICompatibleText, inspectStructuredOutput, shouldKeepDraftAfterQaFailure, MEGA_TIERS } = require('../mega-ai');
const { getRelevantExamples, getDatasetStats, extractTrainingRow, isValidAction } = require('../mega-examples');


test('OpenAI-compatible inference normalizes string, array and object message content', () => {
  assert.equal(extractOpenAICompatibleText({
    choices: [{ message: { content: '{"reply":"ok","actions":[]}' } }]
  }), '{"reply":"ok","actions":[]}');

  assert.equal(extractOpenAICompatibleText({
    choices: [{ message: { content: [
      { type: 'text', text: '{"reply":' },
      { type: 'text', text: '"ok","actions":[]}' }
    ] } }]
  }), '{"reply":"ok","actions":[]}');

  assert.equal(extractOpenAICompatibleText({
    choices: [{ message: { content: { reply: 'ok', actions: [] } } }]
  }), '{"reply":"ok","actions":[]}');
});

test('structured-output diagnostics identify malformed responses without logging their content', () => {
  const invalid = inspectStructuredOutput('private script contents are not JSON', 'mega-scripting');
  assert.equal(invalid.reason, 'invalid_json');
  assert.equal(invalid.roleId, 'mega-scripting');
  assert.equal(invalid.rawType, 'string');
  assert.equal(invalid.parsedJson, false);
  assert.equal(Object.hasOwn(invalid, 'preview'), false);
  assert.equal(Object.hasOwn(invalid, 'raw'), false);

  const missingTasks = inspectStructuredOutput(JSON.stringify({ reply: 'Plan', actions: [] }), 'mega-director');
  assert.equal(missingTasks.reason, 'missing_tasks_array');
});

test('a non-geometry QA outage may preserve an already valid plan, but geometry defects and cancellation fail closed', () => {
  const qaError = Object.assign(new Error('bad QA JSON'), { code: 'MEGA_OUTPUT_RETRY_EXHAUSTED' });
  assert.equal(shouldKeepDraftAfterQaFailure(qaError, false, undefined), true);
  assert.equal(shouldKeepDraftAfterQaFailure(qaError, true, undefined), false);
  assert.equal(shouldKeepDraftAfterQaFailure(Object.assign(new Error('cancelled'), { name: 'AbortError' }), false, undefined), false);
  assert.equal(shouldKeepDraftAfterQaFailure(qaError, false, { aborted: true }), false);
});

test('HF_TOKEN configures FLUX images only; MEGA text inference still requires Gemini or its own endpoint', () => {
  const keys = [
    'MEGA_INFERENCE_URL', 'MEGA_INFERENCE_MODE', 'MEGA_INFERENCE_PROTOCOL',
    'MEGA_HF_ALLOW_PAID', 'MEGA_ALLOW_GEMINI_FALLBACK',
    'GEMINI_API_KEY', 'HF_TOKEN', 'HUGGINGFACEHUB_API_TOKEN'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
    process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'true';
    process.env.HF_TOKEN = 'temporary-test-hf-token';

    assert.equal(getMegaStatus().configured, false,
      'an image-generation token must not make text inference appear available');

    process.env.GEMINI_API_KEY = 'temporary-test-gemini-key';
    assert.equal(getMegaStatus().configured, true,
      'a configured Gemini API key enables the free MEGA text runtime');
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});


test('MEGA bootstrap candidates stay inside the free Gemini allowlist', () => {
  const keys = ['MEGA_LITE_3_5_MODEL', 'MEGA_BOOTSTRAP_MODEL', 'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.MEGA_LITE_3_5_MODEL = 'gemini-3.8-flash';
    process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.8-flash';
    process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.8-flash;gemini-3.6-flash;gemini-pro-unknown';
    process.env.GEMINI_MODEL = 'gemini-3.8-flash';
    const result = getBootstrapModelCandidates('mega-lite-3-5');
    assert.deepEqual(result.models, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    assert.ok(result.models.every(model => ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'].includes(model)));
    assert.equal(result.models.includes('gemini-4-hydrogen'), false,
      'Vertex AI-only model routing must not enter the Gemini Developer API fallback pool');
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
    const lite = getBootstrapModelCandidates('mega-lite');
    const lite2 = getBootstrapModelCandidates('mega-lite-2');
    assert.deepEqual(lite.models, ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash']);
    assert.deepEqual(lite2.models, ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    assert.equal(lite.models.includes('gemini-4-hydrogen'), false);
    assert.equal(lite2.models.includes('gemini-4-hydrogen'), false);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});


test('legacy Vertex-only model IDs are ignored by the Gemini Developer API runtime', () => {
  const keys = ['MEGA_LITE_MODEL', 'MEGA_LITE_2_MODEL', 'MEGA_BOOTSTRAP_MODEL', 'GEMINI_MODEL'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    process.env.MEGA_LITE_MODEL = 'gemini-4-hydrogen';
    process.env.MEGA_LITE_2_MODEL = 'gemini-4-hydrogen';
    process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-4-hydrogen';
    process.env.GEMINI_MODEL = 'gemini-4-hydrogen';
    assert.deepEqual(
      getBootstrapModelCandidates('mega-lite').models,
      ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash']
    );
    assert.deepEqual(
      getBootstrapModelCandidates('mega-lite-2').models,
      ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']
    );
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
    assert.deepEqual(result.models, ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash']);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});



test('Lite receives a deeper but bounded history window while Lite 2.0 remains efficient', () => {
  const history = Array.from({ length: 14 }, (_, index) => ({
    role: index % 2 ? 'model' : 'user',
    parts: [{ text: 'mensaje-' + index + ' ' + 'x'.repeat(5000) }]
  }));
  const lite = normalizeTierHistory(history, 'mega-lite');
  const lite2 = normalizeTierHistory(history, 'mega-lite-2');
  const other = normalizeTierHistory(history, 'mega-lite-3-5');
  assert.ok(lite.length <= 10);
  assert.ok(lite.every(item => item.content.length <= 3200));
  assert.ok(lite.reduce((sum, item) => sum + item.content.length, 0) <= 26000);
  assert.ok(lite2.length <= 9);
  assert.ok(lite2.every(item => item.content.length <= 2800));
  assert.equal(other.length, 12);
  assert.ok(other.every(item => item.content.length === 4000));
});

test('MEGA Lite inherits the Lite 3.5 production work budget without using its longer timeout', () => {
  assert.equal(MEGA_TIERS['mega-lite'].maxTasks, MEGA_TIERS['mega-lite-3-5'].maxTasks);
  assert.equal(MEGA_TIERS['mega-lite'].maxActions, MEGA_TIERS['mega-lite-3-5'].maxActions);
  assert.equal(MEGA_TIERS['mega-lite'].directorTokens, MEGA_TIERS['mega-lite-3-5'].directorTokens);
  assert.equal(MEGA_TIERS['mega-lite'].specialistTokens, MEGA_TIERS['mega-lite-3-5'].specialistTokens);
  assert.equal(MEGA_TIERS['mega-lite'].qaTokens, MEGA_TIERS['mega-lite-3-5'].qaTokens);
  assert.equal(MEGA_TIERS['mega-lite'].qaPasses, 1,
    'Lite uses a single consolidated two-stage QA call to retain its original response window');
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
    'HF_TOKEN',
    'HUGGINGFACEHUB_API_TOKEN',
    'MEGA_FREE_IMAGE_SPACE_URL',
    'GEMINI_API_KEY'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
  process.env.MEGA_INFERENCE_PROTOCOL = 'openai-compatible';
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = '';
  process.env.HF_TOKEN = 'temporary-test-hf-token';
  process.env.MEGA_FREE_IMAGE_SPACE_URL = 'https://black-forest-labs-flux-1-schnell.hf.space';
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.MEGA_HF_ALLOW_PAID;

  const expected = {
    reply: 'Elige una dirección visual.',
    actions: [],
    designOptions: [
      { id: 'option-1', title: 'Minimalista', style: 'Moderno', description: 'Composición limpia', imagePrompt: 'Casa cúbica minimalista con fachada blanca, ventanales amplios y volúmenes desplazados.', palette: ['#112233','#445566','#778899'], preview: 'structure' },
      { id: 'option-2', title: 'Natural', style: 'Orgánico', description: 'Materiales naturales', imagePrompt: 'Casa de madera y piedra con aleros profundos, jardín y volúmenes cálidos.', palette: ['#223344','#556677','#8899AA'], preview: 'environment' },
      { id: 'option-3', title: 'Futurista', style: 'Tecnológico', description: 'Formas geométricas', imagePrompt: 'Casa futurista de geometría angular, paneles metálicos y vidrio azulado.', palette: ['#334455','#667788','#99AABB'], preview: 'ui' }
    ]
  };
  let capturedRequest = null;
  let generatedImages = 0;
  let modelRequests = 0;
  const generatedImagePrompts = [];
  const fakeImageBytes = Buffer.from('fake-flux-image'.repeat(120));
  const fakeImage = fakeImageBytes.toString('base64');
  global.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/gradio_api/call/infer')) {
      generatedImages += 1;
      const body = JSON.parse(options.body);
      generatedImagePrompts.push(body.data[0]);
      return new Response(JSON.stringify({ event_id: 'flux-event-' + generatedImages }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    if (String(url).includes('/gradio_api/call/infer/flux-event-')) {
      const payload = [{
        url: 'https://black-forest-labs-flux-1-schnell.hf.space/gradio_api/file=tmp/' + generatedImages + '.png',
        mime_type: 'image/png'
      }];
      return new Response('event: complete\ndata: ' + JSON.stringify(payload) + '\n\n', {
        status: 200, headers: { 'Content-Type': 'text/event-stream' }
      });
    }
    if (String(url).includes('/gradio_api/file=')) {
      return new Response(fakeImageBytes, { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    if (String(url).includes('/models/')) {
      modelRequests += 1;
      if (modelRequests === 1) {
        return new Response(JSON.stringify({
          error: { code: 400, status: 'INVALID_ARGUMENT', message: 'Model-specific request rejection' }
        }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      capturedRequest = JSON.parse(options.body);
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify(expected) }] } }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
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
    assert.equal(result.imageProvider, 'huggingface-zerogpu');
    assert.equal(result.designOptions[0].imageBase64, fakeImage);
    assert.match(generatedImagePrompts[0], /Casa cúbica minimalista/);
    assert.match(generatedImagePrompts[1], /Casa de madera y piedra/);
    assert.match(generatedImagePrompts[2], /Casa futurista/);
    assert.equal(result.designOptions[0].imagePrompt, expected.designOptions[0].imagePrompt);
    assert.ok(capturedRequest);
    assert.equal(modelRequests, 2, 'a model-specific 400 should try the next allowed Gemini model');
    assert.equal(Object.hasOwn(capturedRequest.generationConfig, 'temperature'), false,
      'Gemini 3.5+ requests must use model-managed sampling settings');
    assert.match(capturedRequest.systemInstruction.parts[0].text, /MEGA PROFESSIONAL QUALITY ENGINE|ESTÁNDAR PROFESIONAL OBLIGATORIO/);
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});


test('built-in MEGA dataset contains only validated examples', () => {
  assert.deepEqual(getDatasetStats(), {
    'mega-build': 4,
    'mega-ui': 2,
    'mega-scripting': 0,
    'mega-gameplay': 0,
    'mega-fx': 0
  });
});

test('training retrieval extracts the task instead of the specialist instruction preamble', () => {
  const example = extractTrainingRow({
    contents: [
      { role: 'user', parts: [{ text: 'Instrucciones del especialista MEGA: texto de referencia.\n\nSolicitud:\nConstruye un faro costero alto con balcón y linterna de cristal.' }] },
      { role: 'model', parts: [{ text: JSON.stringify({
        reply: 'Faro costero.',
        actions: [{
          type: 'CREATE_MODEL_BLUEPRINT',
          objects: [{
            name: 'Tower', shape: 'Cylinder',
            size: [8, 16, 8], position: [0, 8, 0], rotation: [0, 0, 0]
          }]
        }]
      }) }] }
    ]
  }, 'test:faro');

  assert.ok(example);
  assert.equal(example.request, 'Construye un faro costero alto con balcón y linterna de cristal.');
  assert.equal(example.words.has('faro'), true);
  assert.equal(example.words.has('instrucciones'), false);
});

test('MEGA BUILD retrieves the most relevant lighthouse example', () => {
  const references = getRelevantExamples('mega-build', 'Construye un faro costero con torre, balcón y linterna de cristal.');
  assert.match(references, /Faro costero/i);
  assert.match(references, /22 piezas/);
  assert.doesNotMatch(references, /Instrucciones del especialista MEGA/);
});

test('MEGA UI retrieves the store reference without exposing raw script or button names', () => {
  const references = getRelevantExamples('mega-ui', 'Diseña una tienda con lista desplazable y botones de comprar.');
  assert.match(references, /tienda/i);
  assert.match(references, /CREATE_TREE/);
  assert.doesNotMatch(references, /"root"\s*:/, 'examples are summarized, not injected as raw JSON action payloads');
});

test('specialists without approved data do not receive fabricated few-shot examples', () => {
  assert.equal(getRelevantExamples('mega-scripting', 'Crea un sistema de monedas.'), '');
  assert.equal(getRelevantExamples('mega-gameplay', 'Crea un sistema de progresión.'), '');
  assert.equal(getRelevantExamples('mega-fx', 'Agrega efectos de partículas.'), '');
});

test('training data rejects malformed geometry and accepts a valid UI tree', () => {
  assert.equal(isValidAction({
    type: 'CREATE_MODEL_BLUEPRINT',
    objects: [{ name: 'BadPart', shape: 'Block', size: [4, 0, 2], position: [0, 1, 0] }]
  }), false);
  assert.equal(isValidAction({
    type: 'CREATE_MODEL_BLUEPRINT',
    objects: [{ name: 'GoodPart', shape: 'Block', size: [4, 2, 2], position: [0, 1, 0] }]
  }), true);
  assert.equal(isValidAction({
    type: 'CREATE_TREE',
    root: { name: 'Screen', className: 'ScreenGui', children: [] }
  }), true);
});


test('MEGA separates conversation from explicit Roblox Studio work', () => {
  assert.ok(getInstantChatReply('Hola'));
  assert.ok(getInstantChatReply('¿Cómo estás?'));
  assert.equal(getInstantChatReply('¿Qué tal el clima?'), '');
  assert.equal(isConversationalRequest('¿Qué es un RemoteEvent?'), true);
  assert.equal(isConversationalRequest('¿Cómo creo una tienda en Roblox?'), true);
  assert.equal(isConversationalRequest('Explícame cómo funciona un script.'), true);
  assert.equal(isConversationalRequest('Crea una tienda en Roblox.'), false);
  assert.equal(isConversationalRequest('Puedes crear un sistema de monedas?'), false);
  assert.equal(isConversationalRequest('Necesito un script de monedas.'), false);
  assert.equal(isConversationalRequest('¿Qué tal si construyes una base para mi juego?'), false);
  assert.equal(isConversationalRequest('¿Qué tal si me haces una tienda?'), false);
  assert.equal(isConversationalRequest('¿Cómo crear una tienda en Roblox?'), true);
  assert.equal(isConversationalRequest('¿Qué puedes hacer por mí?'), true);
  assert.equal(isConversationalRequest('¿Cómo puedes crearme una tienda?', 'standard'), false);
  assert.equal(isConversationalRequest('¿Puedes programarme un sistema de monedas?', 'standard'), false);
  assert.equal(isConversationalRequest('¿Podrías hacerme una interfaz para mi juego?', 'standard'), false);
  assert.equal(isConversationalRequest('¿Cómo crear una tienda en Roblox?', 'standard'), true);
  assert.equal(isConversationalRequest('¿Qué es un RemoteEvent?', 'standard'), true);
  assert.equal(isConversationalRequest('Explícame cómo funciona un script.', 'standard'), true);
  assert.equal(isConversationalRequest('Crea el juego completo.', 'full-game'), false);
});

test('MEGA chat uses one short Gemini request with minimal reasoning and no build context', async () => {
  const keys = [
    'MEGA_INFERENCE_URL', 'MEGA_INFERENCE_MODE', 'MEGA_ALLOW_GEMINI_FALLBACK',
    'GEMINI_API_KEY', 'MEGA_QUICK_CHAT_MODEL', 'MEGA_BOOTSTRAP_MODEL',
    'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
  process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'true';
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_QUICK_CHAT_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = '';
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.MEGA_BOOTSTRAP_MODEL;
  delete process.env.GEMINI_MODEL;

  let calls = 0;
  let capturedUrl = '';
  let capturedBody = null;
  global.fetch = async (url, options = {}) => {
    calls++;
    capturedUrl = String(url);
    capturedBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: JSON.stringify({
          reply: 'RemoteEvent permite comunicar cliente y servidor.',
          actions: []
        }) }] }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const result = await generateMegaResponse({
      selectedModel: 'mega-lite',
      message: '¿Qué es un RemoteEvent?',
      history: Array.from({ length: 12 }, (_, index) => ({
        role: index % 2 ? 'model' : 'user',
        parts: [{ text: 'historial-' + index }]
      })),
      buildMode: 'standard',
      systemInstruction: 'INSTRUCCIÓN GENERAL DE CONSTRUCCIÓN '.repeat(250),
      signal: undefined
    });
    assert.equal(calls, 1, 'a normal question should use exactly one model request');
    assert.match(capturedUrl, /gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(capturedBody.generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL');
    assert.ok(capturedBody.generationConfig.maxOutputTokens >= 700);
    assert.ok(capturedBody.generationConfig.maxOutputTokens <= 900);
    assert.equal(capturedBody.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(capturedBody.generationConfig.responseSchema.required, ['reply', 'actions']);
    assert.deepEqual(Object.keys(capturedBody.generationConfig.responseSchema.properties), ['reply', 'actions']);
    assert.ok(capturedBody.systemInstruction.parts[0].text.length < 3000,
      'chat receives its dedicated compact guide, not the full construction prompt');
    assert.doesNotMatch(capturedBody.systemInstruction.parts[0].text, /CONTRATO DE ACCIONES DEL PLUGIN/i);
    assert.equal(result.reply, 'RemoteEvent permite comunicar cliente y servidor.');
    assert.deepEqual(result.actions, []);
    assert.equal(result.agentTrace[0].specialist, 'mega-chat');
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('MEGA CHAT receives the connected Roblox Studio project snapshot', async () => {
  const keys = [
    'MEGA_INFERENCE_URL', 'MEGA_INFERENCE_MODE', 'MEGA_ALLOW_GEMINI_FALLBACK',
    'GEMINI_API_KEY', 'MEGA_QUICK_CHAT_MODEL', 'MEGA_BOOTSTRAP_MODEL',
    'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
  process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'true';
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_QUICK_CHAT_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = '';
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.MEGA_BOOTSTRAP_MODEL;
  delete process.env.GEMINI_MODEL;

  let capturedBody = null;
  global.fetch = async (_url, options = {}) => {
    capturedBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: JSON.stringify({
          reply: 'Veo la estructura del proyecto compartida por el plugin.',
          actions: []
        }) }] }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const projectContext = [
      'METADATOS DE LA SESIÓN DE ROBLOX STUDIO:',
      'Versión reportada del plugin: 11.2.0',
      'ESTRUCTURA REAL DEL PROYECTO:',
      JSON.stringify({
        counts: { instances: 84, parts: 52, scripts: 5 },
        services: [{
          service: 'Workspace',
          roots: [{
            name: 'ArenaPrincipal',
            className: 'Model',
            path: 'Workspace.ArenaPrincipal',
            childCount: 24
          }]
        }]
      })
    ].join('\n');

    const result = await generateMegaResponse({
      selectedModel: 'mega-lite',
      message: '¿Qué estructura tiene mi juego?',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      projectContext,
      signal: undefined
    });

    const systemPrompt = capturedBody.systemInstruction.parts[0].text;
    assert.match(systemPrompt, /CONTEXTO DE LA SESIÓN ACTUAL DE ROBLOX STUDIO/);
    assert.match(systemPrompt, /Versión reportada del plugin: 11.2.0/);
    assert.match(systemPrompt, /ArenaPrincipal/);
    assert.match(systemPrompt, /Workspace\.ArenaPrincipal/);
    assert.match(systemPrompt, /no incluye Script\.Source/);
    assert.equal(result.reply, 'Veo la estructura del proyecto compartida por el plugin.');
    assert.deepEqual(result.actions, []);
    assert.equal(result.agentTrace[0].specialist, 'mega-chat');
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('MEGA CHAT receives the connected Roblox Studio snapshot and viewport capture', async () => {
  const keys = [
    'MEGA_INFERENCE_URL', 'MEGA_INFERENCE_MODE', 'MEGA_ALLOW_GEMINI_FALLBACK',
    'GEMINI_API_KEY', 'MEGA_QUICK_CHAT_MODEL', 'MEGA_BOOTSTRAP_MODEL',
    'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
  process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'true';
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_QUICK_CHAT_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = '';
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.MEGA_BOOTSTRAP_MODEL;
  delete process.env.GEMINI_MODEL;

  let capturedBody = null;
  global.fetch = async (_url, options = {}) => {
    capturedBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: JSON.stringify({
          reply: 'Veo la estructura del proyecto compartida por el plugin.',
          actions: []
        }) }] }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  try {
    const projectContext = [
      'METADATOS DE LA SESIÓN DE ROBLOX STUDIO:',
      'Versión reportada del plugin: 11.2.0',
      'ESTRUCTURA REAL DEL PROYECTO:',
      JSON.stringify({
        counts: { instances: 84, parts: 52, scripts: 5 },
        services: [{
          service: 'Workspace',
          roots: [{
            name: 'ArenaPrincipal',
            className: 'Model',
            path: 'Workspace.ArenaPrincipal',
            childCount: 24
          }]
        }]
      })
    ].join('\n');
    const screenshotBase64 = 'A'.repeat(1200);

    const result = await generateMegaResponse({
      selectedModel: 'mega-lite',
      message: '¿Qué estructura tiene mi juego?',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      projectContext,
      visualImageBase64: screenshotBase64,
      signal: undefined
    });

    const systemPrompt = capturedBody.systemInstruction.parts[0].text;
    assert.match(systemPrompt, /CONTEXTO DE LA SESIÓN ACTUAL DE ROBLOX STUDIO/);
    assert.match(systemPrompt, /Versión reportada del plugin: 11.2.0/);
    assert.match(systemPrompt, /ArenaPrincipal/);
    assert.match(systemPrompt, /Workspace\.ArenaPrincipal/);
    assert.match(systemPrompt, /no incluye Script\.Source/);
    assert.match(systemPrompt, /EVIDENCIA VISUAL/);
    const userParts = capturedBody.contents.at(-1).parts;
    assert.equal(userParts[1].inline_data.mime_type, 'image/png');
    assert.equal(userParts[1].inline_data.data, screenshotBase64);
    assert.equal(result.reply, 'Veo la estructura del proyecto compartida por el plugin.');
    assert.deepEqual(result.actions, []);
    assert.equal(result.agentTrace[0].specialist, 'mega-chat');
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('MEGA CHAT safely handles a legacy single-action JSON response without claiming Studio changes', async () => {
  const keys = [
    'MEGA_INFERENCE_URL', 'MEGA_INFERENCE_MODE', 'MEGA_ALLOW_GEMINI_FALLBACK',
    'GEMINI_API_KEY', 'MEGA_QUICK_CHAT_MODEL', 'MEGA_BOOTSTRAP_MODEL',
    'MEGA_BOOTSTRAP_FALLBACK_MODELS', 'GEMINI_MODEL'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  process.env.MEGA_INFERENCE_MODE = 'gemini-bootstrap';
  process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'true';
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_QUICK_CHAT_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = '';
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.MEGA_BOOTSTRAP_MODEL;
  delete process.env.GEMINI_MODEL;
  global.fetch = async () => new Response(JSON.stringify({
    candidates: [{
      content: { parts: [{ text: JSON.stringify({
        action: 'CREATE_PART',
        properties: { name: 'Part', shape: 'Block', size: [4, 1, 4], position: [0, 4, 0] }
      }) }] }
    }]
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  try {
    const result = await generateMegaResponse({
      selectedModel: 'mega-lite',
      message: '¿Qué es una Part en Roblox?',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.deepEqual(result.actions, []);
    assert.match(result.reply, /No se aplicaron cambios/i);
    assert.equal(result.agentTrace[0].specialist, 'mega-chat');
  } finally {
    global.fetch = oldFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('MEGA quick chat preserves assistant and user history roles', () => {
  const history = normalizeQuickChatHistory([
    { role: 'user', text: 'Hola' },
    { role: 'model', text: '¡Hola! ¿Qué necesitas?' },
    { role: 'user', text: 'Explícame RemoteEvent' },
    { role: 'model', text: 'Permite comunicar cliente y servidor.' }
  ], 'mega-lite');
  assert.deepEqual(history.map(item => item.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal(history[1].content, '¡Hola! ¿Qué necesitas?');
  assert.equal(history[3].content, 'Permite comunicar cliente y servidor.');
});
