'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const mega = require('../mega-ai');

test('recognizes each MEGA specialist identifier', () => {
  for (const id of [
    'mega-director',
    'mega-build',
    'mega-scripting',
    'mega-ui',
    'mega-fx',
    'mega-gameplay',
    'mega-lite',
    'mega-lite-2',
    'mega-lite-3-5',
    'mega-go',
    'mega-max'
  ]) {
    assert.equal(mega.isMegaModel(id), true, id);
  }
  assert.equal(mega.isMegaModel('gemini-3.6-flash'), false);
  assert.equal(mega.isMegaModel('unknown-model'), false);
});

test('publishes five MEGA specialists and hides internal inference credentials', () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'test-secret-that-must-not-be-returned';
  try {
    const status = mega.getMegaStatus();
    const catalog = mega.getMegaCatalog();
    assert.equal(status.configured, true);
    assert.equal(status.endpointConfigured, false);
    assert.equal(status.runtimeMode, 'gemini-api');
    assert.equal(status.models.length, 5);
    assert.equal(catalog.length, 5);
    assert.deepEqual(
      catalog.map(model => model.id),
      ['mega-lite', 'mega-lite-2', 'mega-lite-3-5', 'mega-go', 'mega-max']
    );
    assert.deepEqual(
      catalog.map(model => model.name),
      ['MEGA Lite', 'MEGA Lite 2.0', 'MEGA Lite 3.5', 'MEGA GO', 'MEGA MAX']
    );
    assert.equal(catalog.every(model => model.provider === 'mega'), true);
    assert.equal(catalog.filter(model => !model.requiresPaidPlan).every(model => model.available), true);
    assert.equal(catalog.filter(model => model.requiresPaidPlan).every(model => !model.available), true);
    assert.equal(catalog.filter(model => !model.requiresPaidPlan).length, 3);
    assert.equal(catalog.filter(model => model.requiresPaidPlan).length, 2);
    assert.equal(mega.isPaidMegaTier('mega-go'), true);
    assert.equal(mega.isPaidMegaTier('mega-max'), true);
    assert.equal(mega.isPaidMegaTier('mega-lite'), false);
    assert.equal(mega.getMegaTier('mega-lite').qaPasses, 1);
    assert.equal(mega.getMegaTier('mega-lite-2').qaPasses, 1);
    assert.equal(mega.getMegaTier('mega-lite-3-5').qaPasses, 2);
    assert.equal(mega.getMegaTier('mega-go').qaPasses, 2);
    assert.equal(mega.getMegaTier('mega-max').qaPasses, 2);
    assert.ok(mega.getMegaTier('mega-lite').specialistTokens >= 6500);
    assert.ok(mega.getMegaTier('mega-lite-2').specialistTokens > mega.getMegaTier('mega-lite').specialistTokens);
    assert.ok(mega.getMegaTier('mega-lite-3-5').specialistTokens > mega.getMegaTier('mega-lite-2').specialistTokens);
    assert.ok(mega.getMegaTier('mega-go').specialistTokens >= mega.getMegaTier('mega-lite-3-5').specialistTokens);
    assert.equal(mega.getMegaTier('mega-lite').maxActions, 24);
    assert.equal(mega.getMegaTier('mega-lite-2').maxActions, 32);
    assert.equal(mega.getMegaTier('mega-lite-3-5').maxActions, 40);
    assert.equal(mega.getMegaTier('mega-go').maxActions, 40);
    assert.equal(mega.getMegaTier('mega-max').maxActions, 40);
    assert.equal(catalog.some(model => model.id === 'mega-director'), false);
    assert.equal(mega.isMegaModel('mega-director'), true, 'Director remains available internally');
    assert.equal(JSON.stringify(status).includes('test-secret-that-must-not-be-returned'), false);
  } finally {
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
  }
});

test('routes MEGA Lite through the director and coordinates the selected specialists', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';

  const responses = [
    {
      reply: 'Plan breve',
      projectBrief: 'Construcción y lógica para una base.',
      tasks: [
        { specialist: 'mega-build', task: 'Construye la base.', dependsOn: [] },
        { specialist: 'mega-scripting', task: 'Programa la interacción.', dependsOn: [] },
        { specialist: 'mega-ui', task: 'Diseña la interfaz.', dependsOn: [] }
      ]
    },
    { reply: 'Base preparada', actions: [] },
    { reply: 'Interacción preparada', actions: [] }
  ];
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    const next = responses.shift();
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{ text: JSON.stringify(next) }]
          }
        }]
      })
    };
  };

  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-lite',
      message: 'Crea una base con una interacción sencilla',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });

    assert.equal(result.modelUsed, 'MEGA Lite');
    assert.equal(requests.length, 3, 'Lite should plan once and call two specialists');
    assert.deepEqual(
      result.agentTrace.map(agent => agent.specialist),
      ['mega-build', 'mega-scripting']
    );
    assert.match(requests[0].contents.at(-1).parts[0].text, /Máximo 3 tareas/);
    assert.deepEqual(result.actions, []);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('includes strict scope fidelity and intentional color rules in director and specialist prompts', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';

  const responses = [
    { reply: 'Sistema de monedas preparado.', actions: [] }
  ];
  const requests = [];
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    const next = responses.shift();
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }]
      })
    };
  };

  try {
    await mega.generateMegaResponse({
      selectedModel: 'mega-lite',
      message: 'Por cada salto que dé el jugador, gana 5 coins.',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });

    assert.equal(requests.length, 1, 'a clear single-domain task should skip the director round trip');
    const specialistSystem = requests[0].systemInstruction.parts[0].text;
    const specialistTask = requests[0].contents.at(-1).parts[0].text;
    assert.match(specialistSystem, /No agregues mecánicas, objetos, sistemas/);
    assert.match(specialistSystem, /NO significa crear un trampolín/);
    assert.match(specialistSystem, /paleta armónica de 2 a 4 colores/);
    assert.match(specialistTask, /PETICIÓN ORIGINAL/);
    assert.equal(mega.inferFastSpecialist('Por cada salto que dé el jugador, gana 5 coins.'), 'mega-scripting');
    assert.equal(mega.inferFastSpecialist('Haz un juego de que por cada paso que doy gane 1 coin.'), '');
    assert.equal(mega.isNewGameCreationRequest('Haz un juego de que por cada paso que doy gane 1 coin.'), true);
    assert.equal(mega.classifyChangeMode('Arregla el error del contador.'), 'REPAIR');
    assert.equal(mega.classifyChangeMode('Añade una tienda al juego.'), 'EDIT');
    assert.equal(mega.classifyChangeMode('Crea un juego de monedas.'), 'CREATE');

    assert.deepEqual(
      mega.guardIncrementalActions(
        [{type:'DELETE_INSTANCE',path:'Workspace.OldHud'},{type:'SET_PROPERTIES',path:'Workspace.Hud',properties:{Visible:true}}],
        'REPAIR',
        'Arregla el contador que no se actualiza.'
      ),
      [{type:'SET_PROPERTIES',path:'Workspace.Hud',properties:{Visible:true}}]
    );
    assert.equal(
      mega.guardIncrementalActions(
        [{type:'DELETE_INSTANCE',path:'Workspace.OldHud'}],
        'EDIT',
        'Elimina el HUD antiguo.'
      ).length,
      1
    );

  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('passes confirmed Roblox plugin project memory into a targeted repair request', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';

  let captured = null;
  global.fetch = async (_url, options) => {
    captured = JSON.parse(options.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Corregí el script.', actions: [] }) }] } }]
      })
    };
  };

  try {
    await mega.generateMegaResponse({
      selectedModel: 'mega-lite',
      message: 'Arregla el script del contador de coins.',
      history: [],
      buildMode: 'standard',
      projectContext: 'SCRIPT CONFIRMADO: ServerScriptService.CoinCounter. SOURCE: local coins = 0',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.ok(captured);
    assert.match(captured.contents.at(-1).parts[0].text, /SCRIPT CONFIRMADO/);
    assert.match(captured.contents.at(-1).parts[0].text, /ServerScriptService\.CoinCounter/);
    assert.match(captured.systemInstruction.parts[0].text, /MODO REPAIR DETECTADO/);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('retries temporary 503 overloads and automatically switches to a fallback Gemini model', async () => {
  const env = {
    url: process.env.MEGA_INFERENCE_URL,
    key: process.env.GEMINI_API_KEY,
    primary: process.env.MEGA_BOOTSTRAP_MODEL,
    fallback: process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS,
    delay: process.env.MEGA_RETRY_BASE_MS,
    liteModel: process.env.MEGA_LITE_MODEL,
    lite2Model: process.env.MEGA_LITE_2_MODEL,
    lite35Model: process.env.MEGA_LITE_3_5_MODEL
  };
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.5-flash-lite';
  process.env.MEGA_RETRY_BASE_MS = '0';
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    if (calls.length <= 2) {
      return {
        ok: false,
        status: 503,
        headers: { get: () => null },
        json: async () => ({ error: { status: 'UNAVAILABLE', message: 'high demand' } })
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Resuelto con respaldo', actions: [] }) }] } }]
      })
    };
  };
  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-lite',
      message: 'Analiza una construcción',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.equal(result.reply, 'Resuelto con respaldo');
    assert.equal(calls.length, 3);
    assert.match(calls[0], /gemini-3.6-flash/);
    assert.match(calls[1], /gemini-3.6-flash/);
    assert.match(calls[2], /gemini-3.5-flash-lite/);
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries({
      MEGA_INFERENCE_URL:env.url,
      GEMINI_API_KEY:env.key,
      MEGA_BOOTSTRAP_MODEL:env.primary,
      MEGA_BOOTSTRAP_FALLBACK_MODELS:env.fallback,
      MEGA_RETRY_BASE_MS:env.delay,
      MEGA_LITE_MODEL:env.liteModel,
      MEGA_LITE_2_MODEL:env.lite2Model,
      MEGA_LITE_3_5_MODEL:env.lite35Model
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('switches model when one Gemini model has exhausted quota', async () => {
  const env = {
    url: process.env.MEGA_INFERENCE_URL,
    key: process.env.GEMINI_API_KEY,
    primary: process.env.MEGA_BOOTSTRAP_MODEL,
    fallback: process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS,
    delay: process.env.MEGA_RETRY_BASE_MS
  };
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.1-flash-lite';
  process.env.MEGA_RETRY_BASE_MS = '0';
  const calls = [];
  global.fetch = async url => {
    calls.push(String(url));
    if (calls.length === 1) {
      return {
        ok: false,
        status: 429,
        headers: { get: () => null },
        json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota. Check your plan and billing details.' } })
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Resuelto con respaldo de cuota', actions: [] }) }] } }]
      })
    };
  };
  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-build',
      message: 'Analiza una construcción',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.equal(result.reply, 'Resuelto con respaldo de cuota');
    assert.equal(calls.length, 2);
    assert.match(calls[0], /gemini-3.5-flash-lite/);
    assert.match(calls[1], /gemini-3.6-flash/);
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries({
      MEGA_INFERENCE_URL:env.url,
      GEMINI_API_KEY:env.key,
      MEGA_BOOTSTRAP_MODEL:env.primary,
      MEGA_BOOTSTRAP_FALLBACK_MODELS:env.fallback,
      MEGA_RETRY_BASE_MS:env.delay
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('sanitizes final quota and overload errors instead of surfacing provider text', async () => {
  const env = {
    url: process.env.MEGA_INFERENCE_URL,
    key: process.env.GEMINI_API_KEY,
    primary: process.env.MEGA_BOOTSTRAP_MODEL,
    fallback: process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS,
    delay: process.env.MEGA_RETRY_BASE_MS
  };
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.5-flash-lite';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-backup-1,gemini-backup-2';
  process.env.MEGA_RETRY_BASE_MS = '0';
  let calls = 0;
  global.fetch = async () => {
    calls++;
    return {
      ok: false,
      status: 429,
      headers: { get: () => null },
      json: async () => ({ error: { status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota. Check your plan and billing details.' } })
    };
  };
  try {
    await assert.rejects(
      () => mega.generateMegaResponse({
        selectedModel: 'mega-build',
        message: 'Analiza una construcción',
        history: [],
        buildMode: 'standard',
        systemInstruction: 'Test',
        signal: undefined
      }),
      error => {
        assert.equal(error.code, 'MEGA_QUOTA_EXHAUSTED');
        assert.equal(error.message.includes('quota'), false);
        assert.equal(error.message.includes('billing'), false);
        return true;
      }
    );
    assert.equal(calls, 3, 'only the three approved free Gemini Developer API models should be attempted');
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries({
      MEGA_INFERENCE_URL:env.url,
      GEMINI_API_KEY:env.key,
      MEGA_BOOTSTRAP_MODEL:env.primary,
      MEGA_BOOTSTRAP_FALLBACK_MODELS:env.fallback,
      MEGA_RETRY_BASE_MS:env.delay
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('serializes independent specialists on the temporary Gemini runtime to reduce free-tier bursts', async () => {
  const env = {
    url: process.env.MEGA_INFERENCE_URL,
    key: process.env.GEMINI_API_KEY,
    primary: process.env.MEGA_BOOTSTRAP_MODEL,
    fallback: process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS,
    delay: process.env.MEGA_RETRY_BASE_MS
  };
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'parallel-test-model';
  process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'parallel-test-model';
  process.env.MEGA_RETRY_BASE_MS = '0';

  let active = 0;
  let maxActive = 0;
  let callCount = 0;
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    callCount++;
    const isDirector = body.contents.at(-1).parts[0].text.includes('Analiza esta solicitud como director');
    if (isDirector) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({
                  reply: 'Plan',
                  projectBrief: 'Trabajo independiente de construcción y UI.',
                  tasks: [
                    { specialist: 'mega-build', task: 'Construye el elemento solicitado.', dependsOn: [] },
                    { specialist: 'mega-ui', task: 'Construye la interfaz solicitada.', dependsOn: [] }
                  ]
                })
              }]
            }
          }]
        })
      };
    }
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 25));
    active--;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: { parts: [{ text: JSON.stringify({ reply: 'Listo', actions: [] }) }] }
        }]
      })
    };
  };

  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-lite-2',
      message: 'Crea un objeto 3D y una interfaz de bienvenida',
      history: [],
      buildMode: 'full-game',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.equal(result.modelUsed, 'MEGA Lite 2.0');
    assert.equal(callCount, 3);
    assert.equal(maxActive, 1, 'the temporary Gemini runtime should process one specialist request at a time');
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries({
      MEGA_INFERENCE_URL:env.url,
      GEMINI_API_KEY:env.key,
      MEGA_BOOTSTRAP_MODEL:env.primary,
      MEGA_BOOTSTRAP_FALLBACK_MODELS:env.fallback,
      MEGA_RETRY_BASE_MS:env.delay
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('rejects generation clearly when the self-hosted endpoint is missing', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  delete process.env.MEGA_INFERENCE_URL;
  delete process.env.GEMINI_API_KEY;
  try {
    await assert.rejects(
      () => mega.generateMegaResponse({
        selectedModel: 'mega-build',
        message: 'Crea una casa',
        history: [],
        buildMode: 'standard',
        systemInstruction: 'Test',
        signal: undefined
      }),
      error => error && error.code === 'MEGA_NOT_CONFIGURED'
    );
  } finally {
    if (oldUrl !== undefined) process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey !== undefined) process.env.GEMINI_API_KEY = oldKey;
  }
});

test('runs a MEGA specialist through the temporary runtime when no GPU endpoint exists', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
  let captured = null;
  global.fetch = async (url, options) => {
    captured = { url, options };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{ text: JSON.stringify({ reply: 'Especialista listo', actions: [] }) }]
          }
        }]
      })
    };
  };
  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-build',
      message: 'Analiza una construcción',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.equal(result.reply, 'Especialista listo');
    assert.equal(result.modelUsed, 'MEGA BUILD');
    assert.ok(['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].some(model => captured.url.endsWith('/' + model + ':generateContent')));
    assert.equal(captured.options.headers['x-goog-api-key'], 'temporary-test-key');
    assert.equal(JSON.parse(captured.options.body).generationConfig.responseMimeType, 'application/json');
    assert.equal(result.agentTrace[0].model, 'MEGA_TEMPORARY_BASE');
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('repairs malformed and incomplete model output before returning MEGA actions', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';

  const responses = [
    'No puedo devolverlo en ese formato.',
    JSON.stringify({ reply: 'Respuesta parcial, faltan acciones.' }),
    'Resultado:\n```json\n' +
      '{"reply":"Construcción preparada","action":{"type":"CREATE_PART","name":"Base",},}\n' +
      '```'
  ];
  const requests = [];
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    const text = responses.shift();
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text }] } }]
      })
    };
  };

  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-build',
      message: 'Construye una base',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });
    assert.equal(requests.length, 3, 'MEGA should retry twice after invalid output');
    assert.equal(result.reply, 'Construcción preparada');
    assert.deepEqual(result.actions, [{ type: 'CREATE_PART', name: 'Base' }]);
    assert.match(requests[1].contents.at(-1).parts[0].text, /REINTENTO DE FORMATO/);
    assert.match(requests[2].contents.at(-1).parts[0].text, /REINTENTO DE FORMATO/);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});


test('uses the fast lane for long single-domain builds with one complete Lite 2.0 QA review', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
  let calls = 0;
  global.fetch = async (_url, options) => {
    calls++;
    const body = JSON.parse(options.body);
    if (calls === 1) assert.match(body.contents.at(-1).parts[0].text, /TAREA ASIGNADA A MEGA-BUILD/i);
    if (calls === 1) {
      assert.ok(body.contents.at(-1).parts.some(part => part.inline_data?.mime_type === 'image/png'));
      assert.match(body.systemInstruction.parts[0].text, /EVIDENCIA VISUAL/);
    }
    if (calls === 2) assert.match(body.contents.at(-1).parts[0].text, /AUDITORÍA FINAL INTEGRAL/i);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          reply: 'Construcción detallada preparada.',
          actions: [{ type: 'CREATE_PART', name: 'Base', color: 'Dark stone grey' }]
        }) }] } }]
      })
    };
  };
  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-lite-2',
      message: 'Construye un terreno de prueba con dimensiones y superficie bien definidas. '.repeat(3),
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined,
      visualImageBase64: 'A'.repeat(1200)
    });
    assert.equal(calls, 2, 'Lite 2.0 single-domain BUILD skips Director and receives one complete QA review');
    assert.equal(result.actions.length, 1);
    assert.equal(result.agentTrace[0].specialist, 'mega-build');
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('uses a user-friendly failure after all structured-output repairs are exhausted', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  let attempts = 0;
  global.fetch = async () => {
    attempts++;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'texto sin estructura utilizable' }] } }]
      })
    };
  };

  try {
    await assert.rejects(
      () => mega.generateMegaResponse({
        selectedModel: 'mega-build',
        message: 'Construye una estructura',
        history: [],
        buildMode: 'standard',
        systemInstruction: 'Test',
        signal: undefined
      }),
      error => {
        assert.equal(error.code, 'MEGA_OUTPUT_RETRY_EXHAUSTED');
        assert.match(error.message, /MEGA no pudo completar esta solicitud/);
        assert.equal(error.message.includes('JSON'), false);
        return true;
      }
    );
    assert.equal(attempts, 3);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
  }
});


test('retries geometry repair internally until the house passes validation', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';

  const weakHouse = {
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Casa',
    parent: 'Workspace',
    objects: Array.from({ length: 18 }, (_, i) => ({
      name: 'Block' + i,
      shape: 'Block',
      size: [4, 4, 4],
      position: [i * 4, 5, 0],
      color: 'White',
      material: 'Wood'
    }))
  };
  const goodHouse = {
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Casa Moderna',
    parent: 'Workspace',
    objects: [
      {name:'Foundation_Floor',shape:'Block',size:[30,1,24],position:[0,0,0],color:'Dark stone grey',material:'Concrete'},
      {name:'Wall_Front_Left',shape:'Block',size:[11,9,1],position:[-9,5,12],color:'White',material:'Concrete'},
      {name:'Wall_Front_Right',shape:'Block',size:[11,9,1],position:[9,5,12],color:'White',material:'Concrete'},
      {name:'BackWall',shape:'Block',size:[30,9,1],position:[0,5,-12],color:'White',material:'Concrete'},
      {name:'LeftWall',shape:'Block',size:[1,9,24],position:[-15,5,0],color:'White',material:'Concrete'},
      {name:'RightWall',shape:'Block',size:[1,9,24],position:[15,5,0],color:'White',material:'Concrete'},
      {name:'Door',shape:'Block',size:[5,7,0.5],position:[0,3.5,12],color:'Brown',material:'Wood'},
      {name:'Window1',shape:'Block',size:[5,4,0.4],position:[-8,6,12.6],color:'Pastel light blue',material:'Glass'},
      {name:'Window2',shape:'Block',size:[5,4,0.4],position:[8,6,12.6],color:'Pastel light blue',material:'Glass'},
      {name:'RoofLeft',shape:'Wedge',size:[16,5,28],position:[-7,12,0],rotation:[0,0,0],color:'Really black',material:'Slate'},
      {name:'RoofRight',shape:'Wedge',size:[16,5,28],position:[7,12,0],rotation:[0,180,0],color:'Really black',material:'Slate'},
      {name:'Porch',shape:'Block',size:[12,1,5],position:[0,1,15],color:'Brown',material:'Wood'},
      {name:'Step',shape:'Block',size:[8,0.5,2],position:[0,0.5,18],color:'Dark stone grey',material:'Concrete'},
      {name:'Trim1',shape:'Block',size:[30,0.5,0.5],position:[0,9.7,12],color:'Black',material:'Wood'},
      {name:'Window3_Glass',shape:'Block',size:[4,4,0.4],position:[-10,6,-12.6],color:'Pastel light blue',material:'Glass'},
      {name:'Window4_Glass',shape:'Block',size:[4,4,0.4],position:[10,6,-12.6],color:'Pastel light blue',material:'Glass'},
      ...Array.from({length:29}, (_,i) => ({
        name:'WallDetail_'+i,shape:'Block',size:[0.6,0.6,0.6],
        position:[-12+(i%7)*4,2+Math.floor(i/7)*3,-10+(i%3)*10],
        color:['Brown','White','Dark stone grey'][i%3],
        material:['Wood','Concrete','Metal'][i%3]
      }))
    ]
  };
  const responses = [
    {reply:'Te hice una casa.',actions:[weakHouse]},
    {reply:'Ajusté la distribución.',actions:[weakHouse]},
    {reply:'Ahora sí: rehice la casa con volumen, entrada, ventanas y techo.',actions:[goodHouse]}
  ];
  const requests = [];
  global.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    const next = responses.shift();
    return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(next)}]}}]})};
  };
  try {
    assert.equal(mega.analyzeActionGeometry([weakHouse], 'Haz una casa moderna')[0].issues.length > 0, true);
    assert.deepEqual(mega.analyzeActionGeometry([goodHouse], 'Haz una casa moderna')[0].issues, []);
    const result = await mega.generateMegaResponse({
      selectedModel:'mega-lite',
      message:'Haz una casa moderna',
      history:[],
      buildMode:'standard',
      systemInstruction:'Test',
      signal:undefined
    });
    assert.equal(requests.length, 3, 'MEGA must retry a failed geometry repair internally');
    assert.ok(requests[1].generationConfig.maxOutputTokens >= 7000, 'MEGA Lite must reserve enough tokens for a complete house repair');
    assert.ok(requests[2].generationConfig.maxOutputTokens >= 7000, 'the second geometry repair must also have a non-zero budget');
    assert.match(requests[1].contents.at(-1).parts[0].text, /DIAGNÓSTICO GEOMÉTRICO MEDIDO/);
    assert.match(requests[1].contents.at(-1).parts[0].text, /REPARACIÓN OBLIGATORIA/);
    assert.match(requests[2].contents.at(-1).parts[0].text, /DIAGNÓSTICO GEOMÉTRICO MEDIDO/);
    assert.match(requests[2].contents.at(-1).parts[0].text, /REPARACIÓN OBLIGATORIA/);
    assert.equal(result.actions[0].name, 'Casa Moderna');
    assert.equal(mega.analyzeActionGeometry(result.actions, 'Haz una casa moderna')[0].issues.length, 0);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL; else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL; else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('MEGA specialist prompts use a concise natural Roblox developer voice and blueprint construction contract', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
  let captured;
  global.fetch = async (_url, options) => {
    captured = JSON.parse(options.body);
    return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify({reply:'Va, te construyo una casa con volumen y fachada.',actions:[]})}]}}]})};
  };
  try {
    await mega.generateMegaResponse({
      selectedModel:'mega-lite',
      message:'Analiza una construcción medieval de madera y piedra',
      history:[],
      buildMode:'standard',
      systemInstruction:'Test',
      signal:undefined
    });
    const prompt = captured.systemInstruction.parts[0].text;
    assert.match(prompt, /desarrollador experimentado de Roblox Studio/);
    assert.match(prompt, /respuestas visibles deben ser cortas y humanas/);
    assert.match(prompt, /CREATE_MODEL_BLUEPRINT/);
    assert.match(prompt, /No entregues una construcción genérica hecha de cubos repetidos/);
    assert.match(captured.contents.at(-1).parts[0].text, /REFERENCIAS INTERNAS DEL DATASET MEGA/);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL; else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL; else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});

test('compacts oversized specialist output internally instead of asking the user to split the request', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
  const oversized = Array.from({length:25}, (_,i) => ({type:'CREATE_PART',name:'Piece'+i,parent:'Workspace',size:[2,2,2],position:[i*3,2,0]}));
  const compacted = Array.from({length:24}, (_,i) => ({type:'CREATE_PART',name:'Piece'+i,parent:'Workspace',size:[2,2,2],position:[i*3,2,0]}));
  const prompts = [];
  const responses = [
    {reply:'Preparé las piezas.',actions:oversized},
    {reply:'Integré las piezas dentro del límite.',actions:compacted},
    {reply:'Auditoría completada.',actions:compacted}
  ];
  global.fetch = async (_url, options) => {
    prompts.push(JSON.parse(options.body));
    const next = responses.shift();
    return {ok:true,status:200,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(next)}]}}]})};
  };
  try {
    const result = await mega.generateMegaResponse({
      selectedModel:'mega-lite',
      message:'Construye un terreno con once piezas en Workspace',
      history:[],
      buildMode:'standard',
      systemInstruction:'Test',
      signal:undefined
    });
    assert.equal(prompts.length,2);
    assert.match(prompts[1].contents.at(-1).parts[0].text,/INTEGRACIÓN INTERNA OBLIGATORIA/);
    assert.equal(prompts.some(prompt => /AUDITORÍA FINAL INTEGRAL/.test(prompt.contents.at(-1).parts[0].text)), false);
    assert.equal(result.actions.length,24);
    assert.equal(result.reply,'Integré las piezas dentro del límite.');
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL; else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL; else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});


test('routes a new step-reward game through Director, build, gameplay, scripting, and UI', async () => {
  const oldUrl = process.env.MEGA_INFERENCE_URL;
  const oldKey = process.env.GEMINI_API_KEY;
  const oldModel = process.env.MEGA_BOOTSTRAP_MODEL;
  const oldFetch = global.fetch;
  delete process.env.MEGA_INFERENCE_URL;
  process.env.GEMINI_API_KEY = 'temporary-test-key';
  process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';

  const responses = [
    {
      reply: 'Plan de juego completo.',
      projectBrief: 'Juego de pasos con monedas y HUD.',
      tasks: [
        { specialist: 'mega-build', task: 'Prepara el espacio de juego y el spawn.', dependsOn: [] },
        { specialist: 'mega-gameplay', task: 'Define los pasos válidos y la recompensa por paso.', dependsOn: [] },
        { specialist: 'mega-scripting', task: 'Implementa la lógica de servidor y actualización de estado.', dependsOn: [] },
        { specialist: 'mega-ui', task: 'Construye el HUD de pasos y monedas con feedback de recompensa.', dependsOn: [] }
      ]
    },
    { reply: 'Entorno del juego listo.', actions: [] },
    { reply: 'Reglas del juego listas.', actions: [] },
    { reply: 'Sistema de pasos y monedas listo.', actions: [] },
    { reply: 'HUD y feedback listos.', actions: [] }
  ];
  const requests = [];
  global.fetch = async (_url, options) => {
    requests.push(JSON.parse(options.body));
    const next = responses.shift() || { reply: 'Respuesta de respaldo del especialista.', actions: [] };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(next) }] } }]
      })
    };
  };

  try {
    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-lite',
      message: 'Haz un juego de que por cada paso que doy gane 1 coin.',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });

    assert.equal(requests.length, 5, 'Director should coordinate four core specialists');
    assert.deepEqual(
      result.agentTrace.map(agent => agent.specialist),
      ['mega-build', 'mega-gameplay', 'mega-scripting', 'mega-ui']
    );
    assert.match(requests[0].contents.at(-1).parts[0].text, /INTELIGENCIA DE JUEGO/);
    assert.match(requests[0].systemInstruction.parts[0].text, /MODO CREATE DETECTADO/);
    assert.match(requests[4].systemInstruction.parts[0].text, /MODO CREATE DETECTADO/);
    assert.equal(result.actions.length, 0);
  } finally {
    global.fetch = oldFetch;
    if (oldUrl === undefined) delete process.env.MEGA_INFERENCE_URL;
    else process.env.MEGA_INFERENCE_URL = oldUrl;
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.MEGA_BOOTSTRAP_MODEL;
    else process.env.MEGA_BOOTSTRAP_MODEL = oldModel;
  }
});


test('MEGA BUILD geometry audit rejects missing, zero, and malformed part dimensions', () => {
  const makePart = (index, overrides = {}) => ({
    name: 'Tower_Part_' + index,
    shape: 'Block',
    size: [2 + (index % 2), 2, 2],
    position: [index * 2, index * 2, (index % 3) * 3],
    rotation: [0, 0, 0],
    color: 'Dark stone grey',
    material: 'Concrete',
    ...overrides
  });
  const valid = Array.from({ length: 8 }, (_, index) => makePart(index));
  assert.deepEqual(mega.analyzeActionGeometry([{
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Tower',
    objects: valid
  }], 'Construye una torre').flatMap(report => report.issues), []);

  const invalid = valid.map(part => ({ ...part }));
  invalid[0].size = [0, 2, 2];
  invalid[1].size = [2, 'bad', 2];
  invalid[2].position = [0, null, 0];
  invalid[3].rotation = [0, 'sideways', 0];
  const report = mega.analyzeActionGeometry([{
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Tower',
    objects: invalid
  }], 'Construye una torre')[0];
  assert.equal(report.invalidSizeParts, 2);
  assert.equal(report.invalidPositionParts, 1);
  assert.equal(report.invalidRotationParts, 1);
  assert.ok(report.issues.some(issue => /dimensiones ausentes/.test(issue)));
  assert.ok(report.issues.some(issue => /posición XYZ/.test(issue)));
  assert.ok(report.issues.some(issue => /rotación XYZ/.test(issue)));
});

test('MEGA BUILD duplicate detection distinguishes different shapes and rotations', () => {
  const parts = Array.from({ length: 8 }, (_, index) => ({
    name: 'Part_' + index,
    shape: index === 0 ? 'Block' : index === 1 ? 'Wedge' : 'Block',
    size: [2, 2, 2],
    position: [index * 2, index * 2, (index % 3) * 3],
    rotation: [0, index === 1 ? 90 : 0, 0],
    color: 'White',
    material: 'Concrete'
  }));
  const report = mega.analyzeActionGeometry([{
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'TestModel',
    objects: parts
  }], 'Construye una torre')[0];
  assert.equal(report.duplicateParts, 0);
});


test('Hugging Face provider billing stays disabled unless explicitly opted in', () => {
  const keys = [
    'MEGA_INFERENCE_MODE','MEGA_INFERENCE_URL','MEGA_HF_ALLOW_PAID',
    'HF_TOKEN','HUGGINGFACEHUB_API_TOKEN','MEGA_HF_MODEL','MEGA_MODEL_ID',
    'MEGA_BASE_MODEL','MEGA_BUILD_MODEL','GEMINI_API_KEY','MEGA_ALLOW_GEMINI_FALLBACK'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) delete process.env[key];
    process.env.MEGA_INFERENCE_MODE = 'auto';
    process.env.HF_TOKEN = 'hf-test-token';
    process.env.MEGA_HF_MODEL = 'Angiblox/mega-roblox-core';
    process.env.MEGA_HF_ALLOW_PAID = 'false';
    const blocked = mega.getMegaStatus();
    assert.equal(blocked.ownEngineConfigured, false);
    assert.equal(blocked.paidInferenceOptIn, false);
    assert.equal(blocked.runtimeMode, 'unavailable');

    process.env.MEGA_HF_ALLOW_PAID = 'true';
    const enabled = mega.getMegaStatus();
    assert.equal(enabled.ownEngineConfigured, true);
    assert.equal(enabled.primaryProvider, 'huggingface-inference-providers');
    assert.equal(enabled.runtimeMode, 'mega-own-inference');
    assert.equal(enabled.baseModel, 'Angiblox/mega-roblox-core');
  } finally {
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('routes a specialist through the configured MEGA-owned OpenAI-compatible endpoint', async () => {
  const keys = [
    'MEGA_INFERENCE_MODE','MEGA_INFERENCE_URL','MEGA_INFERENCE_API_KEY',
    'MEGA_MODEL_ID','MEGA_BUILD_MODEL','GEMINI_API_KEY','MEGA_ALLOW_GEMINI_FALLBACK',
    'HF_TOKEN','MEGA_HF_ALLOW_PAID','MEGA_INFERENCE_JSON_MODE'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  let captured = null;
  try {
    for (const key of keys) delete process.env[key];
    process.env.MEGA_INFERENCE_MODE = 'custom';
    process.env.MEGA_INFERENCE_URL = 'https://mega-own-engine.example/v1/chat/completions';
    process.env.MEGA_MODEL_ID = 'Angiblox/mega-roblox-core';
    process.env.MEGA_INFERENCE_API_KEY = 'test-own-engine-key';
    process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'false';
    global.fetch = async (url, options) => {
      captured = { url: String(url), options };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: JSON.stringify({ reply: 'Respuesta del motor propio', actions: [] })
            }
          }]
        })
      };
    };

    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-build',
      message: 'Analiza esta construcción',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });

    assert.equal(captured.url, 'https://mega-own-engine.example/v1/chat/completions');
    assert.equal(captured.options.headers.Authorization, 'Bearer test-own-engine-key');
    assert.equal(JSON.parse(captured.options.body).model, 'Angiblox/mega-roblox-core');
    assert.equal(result.agentTrace[0].provider, 'mega-own-endpoint');
    assert.equal(result.agentTrace[0].fallbackUsed, false);
    assert.equal(result.inference.specialistsOnOwnEngine, 1);
    assert.equal(result.inference.usedTemporaryGeminiFallback, false);
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('uses Gemini only as a temporary fallback when the MEGA-owned endpoint is unavailable', async () => {
  const keys = [
    'MEGA_INFERENCE_MODE','MEGA_INFERENCE_URL','MEGA_INFERENCE_API_KEY',
    'MEGA_MODEL_ID','MEGA_BUILD_MODEL','GEMINI_API_KEY','MEGA_ALLOW_GEMINI_FALLBACK',
    'MEGA_BOOTSTRAP_MODEL','MEGA_BOOTSTRAP_FALLBACK_MODELS','MEGA_RETRY_BASE_MS',
    'HF_TOKEN','MEGA_HF_ALLOW_PAID'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  const urls = [];
  try {
    for (const key of keys) delete process.env[key];
    process.env.MEGA_INFERENCE_MODE = 'custom';
    process.env.MEGA_INFERENCE_URL = 'https://mega-own-engine.example/v1/chat/completions';
    process.env.MEGA_MODEL_ID = 'Angiblox/mega-roblox-core';
    process.env.GEMINI_API_KEY = 'temporary-test-gemini-key';
    process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'true';
    process.env.MEGA_BOOTSTRAP_MODEL = 'gemini-3.6-flash';
    process.env.MEGA_BOOTSTRAP_FALLBACK_MODELS = 'gemini-3.6-flash';
    process.env.MEGA_RETRY_BASE_MS = '0';

    global.fetch = async url => {
      urls.push(String(url));
      if (String(url).includes('mega-own-engine.example')) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: { message: 'temporary unavailable' } })
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{
            content: {
              parts: [{ text: JSON.stringify({ reply: 'Respaldo temporal', actions: [] }) }]
            }
          }]
        })
      };
    };

    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-build',
      message: 'Analiza esta construcción',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });

    assert.equal(urls.length, 2);
    assert.equal(urls[0], 'https://mega-own-engine.example/v1/chat/completions');
    assert.match(urls[1], /generativelanguage.googleapis.com/);
    assert.equal(result.reply, 'Respaldo temporal');
    assert.equal(result.agentTrace[0].fallbackUsed, true);
    assert.equal(result.inference.usedTemporaryGeminiFallback, true);
    assert.equal(result.agentTrace[0].provider, 'gemini-temporary-fallback');
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});



test('routes MEGA requests through the queued Hugging Face Space API protocol', async () => {
  const keys = [
    'MEGA_INFERENCE_MODE','MEGA_INFERENCE_PROTOCOL','MEGA_INFERENCE_URL',
    'MEGA_INFERENCE_API_KEY','MEGA_MODEL_ID','MEGA_BUILD_MODEL',
    'GEMINI_API_KEY','MEGA_ALLOW_GEMINI_FALLBACK','HF_TOKEN','MEGA_HF_ALLOW_PAID'
  ];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const oldFetch = global.fetch;
  const calls = [];
  try {
    for (const key of keys) delete process.env[key];
    process.env.MEGA_INFERENCE_MODE = 'custom';
    process.env.MEGA_INFERENCE_PROTOCOL = 'gradio-space';
    process.env.MEGA_INFERENCE_URL = 'https://angiblox-mega.hf.space';
    process.env.MEGA_INFERENCE_API_KEY = 'hf-test-read-token';
    process.env.MEGA_MODEL_ID = 'Angiblox/mega-roblox-core';
    process.env.MEGA_ALLOW_GEMINI_FALLBACK = 'false';

    global.fetch = async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (options.method === 'POST') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ event_id: 'test-event-123' })
        };
      }
      return {
        ok: true,
        status: 200,
        text: async () => (
          'event: complete\ndata: ' +
          JSON.stringify([{
            choices: [{
              message: {
                content: JSON.stringify({ reply: 'Respuesta de MEGA Space', actions: [] })
              }
            }]
          }]) +
          '\n\n'
        )
      };
    };

    const result = await mega.generateMegaResponse({
      selectedModel: 'mega-build',
      message: 'Analiza esta construcción',
      history: [],
      buildMode: 'standard',
      systemInstruction: 'Test',
      signal: undefined
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].url, 'https://angiblox-mega.hf.space/gradio_api/call/generate_chat');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer hf-test-read-token');
    assert.deepEqual(calls[1].url, 'https://angiblox-mega.hf.space/gradio_api/call/generate_chat/test-event-123');
    const requestData = JSON.parse(calls[0].options.body).data;
    assert.equal(Array.isArray(requestData[0]), true);
    assert.equal(requestData[0].some(item => item.role === 'system'), true);
    assert.equal(requestData[3], 2048);
    assert.equal(result.reply, 'Respuesta de MEGA Space');
    assert.equal(result.agentTrace[0].provider, 'mega-huggingface-space');
    assert.equal(result.inference.specialistsOnOwnEngine, 1);
    assert.equal(result.inference.usedTemporaryGeminiFallback, false);
  } finally {
    global.fetch = oldFetch;
    for (const [key,value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
