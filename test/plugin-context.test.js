'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPluginCapabilityContext } = require('../agents/plugin-context');

test('reports plugin version and declared capabilities without claiming execution', () => {
  const context = buildPluginCapabilityContext({
    version: '10.4.0',
    capabilities: ['CREATE_PART', 'TOOLBOX_SEARCH', 'CREATE_TREE']
  });
  assert.match(context, /10\.4\.0/);
  assert.match(context, /TOOLBOX_SEARCH/);
  assert.match(context, /no una prueba de ejecución/);
  assert.match(context, /nunca inventes acciones/);
});

test('clearly reports when Toolbox capabilities are not present', () => {
  const context = buildPluginCapabilityContext({
    version: '10.4.0',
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
