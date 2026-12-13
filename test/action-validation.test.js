'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateAction, describeActionValidationFailure, normalizeBrickColor, normalizeMaterialName, normalizePartShape, validPath, validClientId, validCode, validPluginVersion, validPluginCapabilities, validPluginFeatures, resolveTrustProxyHops } = require('../server');

test('IMPORT_TOOLBOX_ASSET accepts only a real numeric ID and a valid project parent', () => {
  const action = validateAction({
    type: 'IMPORT_TOOLBOX_ASSET',
    assetId: '123456789',
    parent: 'Workspace',
    name: 'TreeModel',
    maxInstances: 900
  });
  assert.ok(action);
  assert.equal(action.assetId, '123456789');
  assert.equal(action.parent, 'Workspace');
  assert.equal(action.name, 'TreeModel');
  assert.equal(action.maxInstances, 900);
  assert.equal(validateAction({ type: 'IMPORT_TOOLBOX_ASSET', assetId: 'not-an-id' }), null);
  assert.equal(validateAction({ type: 'IMPORT_TOOLBOX_ASSET', assetId: '123456789', parent: 'Workspace..Part' }), null);
  assert.equal(validateAction({ type: 'IMPORT_TOOLBOX_ASSET', assetId: '1e8' }), null);
  assert.equal(validateAction({ type: 'IMPORT_TOOLBOX_ASSET', assetId: '0' }), null);
});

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

test('CREATE_LIGHT_RIG requires an exact BasePart target path; parent is not a substitute', () => {
  const valid = validateAction({
    type: 'CREATE_LIGHT_RIG',
    target: 'Workspace.LampBase',
    count: 4,
    range: 32,
    brightness: 1.8,
    color: [255, 145, 55],
    lightType: 'PointLight',
    shadows: true,
    name: 'LampRig'
  });
  assert.ok(valid);
  assert.equal(valid.target, 'Workspace.LampBase');
  assert.equal(valid.count, 4);

  const invalid = {
    type: 'CREATE_LIGHT_RIG',
    parent: 'Workspace',
    count: 4,
    brightness: 1.8,
    color: [255, 145, 55]
  };
  assert.equal(validateAction(invalid), null);
  assert.equal(describeActionValidationFailure(invalid), 'CREATE_LIGHT_RIG_missing_required_target');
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


test('uses semantic material/name color when a visual part omits color', () => {
  const glass = validateAction({
    type: 'CREATE_PART', name: 'ShopWindowGlass', material: 'Glass',
    size: [4, 3, 0.2], position: [0, 5, 0]
  });
  const timber = validateAction({
    type: 'CREATE_PART', name: 'WoodenDoor', material: 'Wood',
    size: [2, 4, 0.5], position: [0, 3, 0]
  });
  assert.equal(glass.color, 'pastel light blue');
  assert.equal(timber.color, 'pastel brown');
});

test('accepts explicit RGB Color3 arrays for model parts', () => {
  const action = validateAction({
    type: 'CREATE_MODEL_BLUEPRINT', name: 'RGBModel', parent: 'Workspace',
    objects: [{
      name: 'AccentPart', size: [2, 2, 2], position: [0, 3, 0],
      color: [255, 115, 35], material: 'SmoothPlastic', shape: 'Block'
    }]
  });
  assert.ok(action);
  assert.deepEqual(action.objects[0].color, [255, 115, 35]);
});

test('preserves validated STUDS styling metadata on GUI tree nodes', () => {
  const action = validateAction({
    type: 'CREATE_TREE', parent: 'StarterGui',
    root: {
      className: 'ScreenGui', name: 'StudsTestGui',
      children: [{
        className: 'Frame', name: 'MainPanel',
        properties: {Size: [0, 400, 0, 300]},
        style: {
          studs: true, cornerRadius: 6, stroke: [240, 150, 65],
          strokeThickness: 1.5, padding: 10,
          studColor: 'medium stone grey'
        }
      }]
    }
  });
  assert.ok(action);
  assert.equal(action.root.children[0].style.studs, true);
  assert.equal(action.root.children[0].style.cornerRadius, 6);
  assert.deepEqual(action.root.children[0].style.stroke, [240, 150, 65]);
  assert.equal(action.root.children[0].style.studColor, 'medium stone grey');
});

test('rejects invalid STUDS UI style metadata instead of forwarding it', () => {
  const action = validateAction({
    type: 'CREATE_TREE', parent: 'StarterGui',
    root: {
      className: 'ScreenGui',
      children: [{
        className: 'Frame', name: 'MainPanel',
        style: {studs: 'yes'}
      }]
    }
  });
  assert.equal(action, null);
});


test('validates plugin feature flags without accepting unknown capabilities', () => {
  assert.deepEqual(validPluginFeatures([
    'native_stud_surfaces', 'stud_ui_accents', 'queue_auto_continue',
    'unknown_feature', 'RGB_COLOR_SUPPORT'
  ]), [
    'NATIVE_STUD_SURFACES', 'STUD_UI_ACCENTS', 'QUEUE_AUTO_CONTINUE', 'RGB_COLOR_SUPPORT'
  ]);
});

test('normalizes AI blueprint null optionals, enum prefixes, object vectors and hex colors', () => {
  const action = validateAction({
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'ModernHouse',
    parent: null,
    primaryPart: null,
    pivot: null,
    objects: [{
      name: 'MainWall',
      size: { x: 12, y: 8, z: 1 },
      position: { X: 0, Y: 4, Z: -6 },
      rotation: { x: 0, y: 0, z: 0 },
      color: '#E9DCCB',
      material: 'Enum.Material.Concrete',
      shape: 'Enum.PartType.Block'
    }]
  });
  assert.ok(action);
  assert.equal(action.parent, undefined);
  assert.equal(action.primaryPart, undefined);
  assert.equal(action.pivot, undefined);
  assert.deepEqual(action.objects[0].size, [12, 8, 1]);
  assert.deepEqual(action.objects[0].position, [0, 4, -6]);
  assert.deepEqual(action.objects[0].color, [233, 220, 203]);
  assert.equal(action.objects[0].material, 'Concrete');
  assert.equal(action.objects[0].shape, 'Block');
});
