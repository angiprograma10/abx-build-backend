'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPluginCapabilityContext } = require('../agents/plugin-context');

test('reports plugin version and declared capabilities without claiming execution', () => {
  const context = buildPluginCapabilityContext({
    version: '10.5.0',
    capabilities: ['CREATE_PART', 'TOOLBOX_SEARCH', 'CREATE_TREE']
  });
  assert.match(context, /10\.5\.0/);
  assert.match(context, /TOOLBOX_SEARCH/);
  assert.match(context, /no una prueba de ejecución/);
  assert.match(context, /nunca inventes acciones/);
});

test('clearly reports when Toolbox capabilities are not present', () => {
  const context = buildPluginCapabilityContext({
    version: '10.5.0',
    capabilities: ['CREATE_PART', 'CREATE_TREE']
  });
  assert.match(context, /No se reporta una capacidad operativa/);
  assert.match(context, /no asumas acceso directo/i);
});

test('handles missing and malformed plugin metadata safely', () => {
  const context = buildPluginCapabilityContext({
    version: null,
    capabilities: ['CREATE_PART', null, 4, '  ']
  });
  assert.match(context, /no reportada/);
  assert.match(context, /CREATE_PART/);
  assert.doesNotMatch(context, /null|undefined/);
});


test('passes verified STUDS, color, queue and action-memory features to MEGA agents', () => {
  const context = buildPluginCapabilityContext({
    version: '10.5.0',
    capabilities: ['CREATE_TREE', 'CREATE_MODEL_BLUEPRINT'],
    features: [
      'NATIVE_STUD_SURFACES', 'STUD_UI_ACCENTS',
      'SEMANTIC_COLOR_FALLBACKS', 'RGB_COLOR_SUPPORT',
      'QUEUE_AUTO_CONTINUE', 'QUEUE_PROGRESS_UI', 'ACTION_RESULT_MEMORY', 'BUILD_QUALITY_AUDIT'
    ]
  });
  assert.match(context, /superficies STUDS\/INLET nativas/i);
  assert.match(context, /style\.studs=true/i);
  assert.match(context, /colores semánticos/i);
  assert.match(context, /RGB \[r,g,b\]/i);
  assert.match(context, /avanza automáticamente/i);
  assert.match(context, /memoria de sesión/i);
  assert.match(context, /AUDIT_BUILD_QUALITY/i);
  assert.match(context, /solo lectura/i);
  assert.match(context, /no como prueba de Play Test/i);
});
