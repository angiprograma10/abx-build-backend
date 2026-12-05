'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getRelevantExamples } = require('../mega-examples');

test('retrieves relevant BUILD examples from the committed MEGA dataset', () => {
  const result = getRelevantExamples(
    'mega-build',
    'Construye una torre medieval de madera y piedra con plataforma y techo inclinado.',
    2
  );
  assert.match(result, /REFERENCIAS INTERNAS DEL DATASET MEGA/);
  assert.match(result, /torre/i);
  assert.match(result, /CREATE_MODEL_BLUEPRINT/);
  assert.ok(result.length <= 5200);
});

test('retrieves relevant UI examples without exposing full action payloads', () => {
  const result = getRelevantExamples(
    'mega-ui',
    'Diseña un HUD de monedas y nivel compacto en la esquina superior derecha con fondo azul.',
    2
  );
  assert.match(result, /HUD/i);
  assert.match(result, /CREATE_TREE/);
  assert.match(result, /CoinsValue|StatsPanel/);
  assert.ok(result.length <= 5200);
  assert.equal(result.includes('"objects":['), false);
});

test('does not inject unrelated examples into other specialists', () => {
  assert.equal(getRelevantExamples('mega-scripting', 'haz un script de monedas'), '');
  assert.equal(getRelevantExamples('mega-build', 'explica qué es una variable'), '');
});
