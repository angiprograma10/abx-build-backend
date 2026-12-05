'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateAction, normalizeBrickColor, normalizeMaterialName, normalizePartShape, validPath, validClientId, validCode, validPluginVersion, validPluginCapabilities, resolveTrustProxyHops } = require('../server');

test('normalizes BrickColor names without changing their intended palette', () => {
  assert.equal(normalizeBrickColor('Dark Stone Grey'), 'dark stone grey');
  assert.equal(normalizeBrickColor('dark_stone_grey'), 'dark stone grey');
  assert.equal(normalizeBrickColor('PASTEL LIGHT BLUE'), 'pastel light blue');
  assert.equal(normalizeBrickColor('really black'), 'really black');
  assert.equal(normalizeBrickColor('not a Roblox color'), '');
});

test('normalizes Roblox material and part-shape names case-insensitively', () => {
  assert.equal(normalizeMaterialName('wood planks'), 'WoodPlanks');
  assert.equal(normalizeMaterialName('CONCRETE'), 'Concrete');
  assert.equal(normalizePartShape('corner wedge'), 'CornerWedge');
  assert.equal(normalizePartShape('wedge'), 'Wedge');
});

test('CREATE_PART preserves requested color, material and shape casing', () => {
  const action = validateAction({
    type: 'CREATE_PART', name: 'Roof', size: [8, 2, 8], position: [0, 5, 0],
    color: 'Dark Stone Grey', material: 'slate', shape: 'wedge'
  });
  assert.ok(action);
  assert.equal(action.color, 'dark stone grey');
  assert.equal(action.material, 'Slate');
  assert.equal(action.shape, 'Wedge');
});

test('CREATE_MODEL_BLUEPRINT keeps a multi-color palette instead of defaulting every part to blue', () => {
  const action = validateAction({
    type: 'CREATE_MODEL_BLUEPRINT', name: 'TestHouse', parent: 'Workspace',
    objects: [
      { name: 'Wall', size: [8, 6, 1], position: [0, 3, 0], color: 'Beige', material: 'concrete', shape: 'block' },
      { name: 'Roof', size: [8, 2, 6], position: [0, 7, 0], color: 'Dark Stone Grey', material: 'slate', shape: 'wedge' },
      { name: 'Window', size: [2, 2, 0.2], position: [0, 4, 0.6], color: 'Pastel Light Blue', material: 'glass', shape: 'block' }
    ]
  });
  assert.ok(action);
  assert.deepEqual(action.objects.map(part => part.color), ['beige', 'dark stone grey', 'pastel light blue']);
  assert.deepEqual(action.objects.map(part => part.material), ['Concrete', 'Slate', 'Glass']);
});

test('invalid explicit colors fail validation instead of silently becoming blue', () => {
  const action = validateAction({ type: 'CREATE_PART', name: 'BadColor', color: 'ultraviolet chrome' });
  assert.equal(action, null);
});

test('SET_PROPERTIES canonicalizes color and material enum values', () => {
  const action = validateAction({
    type: 'SET_PROPERTIES', path: 'Workspace.Part',
    properties: { Color: 'Dark Stone Grey', Material: 'wood planks' }
  });
  assert.ok(action);
  assert.deepEqual(action.properties, [
    { name: 'Color', value: 'dark stone grey', kind: 'BrickColor' },
    { name: 'Material', value: { enum: 'Material', name: 'WoodPlanks' }, kind: 'Enum' }
  ]);
});

test('SET_PROPERTIES normalizes typed BrickColor and Enum payloads too', () => {
  const action = validateAction({
    type: 'SET_PROPERTIES',
    path: 'Workspace.Part',
    properties: {
      Color: { value: 'PASTEL LIGHT BLUE', kind: 'BrickColor' },
      Material: { value: { enum: 'Material', name: 'wood planks' }, kind: 'Enum' }
    }
  });
  assert.ok(action);
  assert.deepEqual(action.properties, [
    { name: 'Color', value: 'pastel light blue', kind: 'BrickColor' },
    { name: 'Material', value: { enum: 'Material', name: 'WoodPlanks' }, kind: 'Enum' }
  ]);
});

test('identifiers and paths reject overlong values instead of accepting truncated prefixes', () => {
  assert.equal(validCode('12345'), '12345');
  assert.equal(validCode('123456'), '');
  assert.equal(validCode(' 12345 '), '12345');
  assert.equal(validClientId('a'.repeat(80)), 'a'.repeat(80));
  assert.equal(validClientId('a'.repeat(81)), '');
  assert.equal(validPluginVersion('v10.4.0'), '10.4.0');
  assert.equal(validPluginVersion('1.2.3'.padEnd(41, 'x')), '');
  assert.equal(validPath('Workspace.Model.Part'), 'Workspace.Model.Part');
  assert.equal(validPath('Workspace.' + 'A'.repeat(300)), '');
});

test('plugin capability names are validated without truncation', () => {
  assert.deepEqual(validPluginCapabilities(['create_part', 'CREATE_PART', 'BAD CAPABILITY', 'X'.repeat(81)]), ['CREATE_PART']);
});

test('trust proxy defaults to one hop on Render and remains configurable', () => {
  assert.equal(resolveTrustProxyHops(undefined, true), 1);
  assert.equal(resolveTrustProxyHops(undefined, false), 0);
  assert.equal(resolveTrustProxyHops('2', true), 2);
  assert.equal(resolveTrustProxyHops('0', true), 0);
  assert.equal(resolveTrustProxyHops('invalid', true), 1);
  assert.equal(resolveTrustProxyHops('99', false), 0);
});
