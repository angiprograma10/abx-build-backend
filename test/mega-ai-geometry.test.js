'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeActionGeometry, isComplexGeometryRequest } = require('../mega-ai');

function makeHouse() {
  const objects = [];
  const add = (name, position, color = 'Beige', material = 'Concrete') => {
    objects.push({ name, shape: 'Block', size: [2, 1, 2], position, rotation: [0, 0, 0], color, material, anchored: true, canCollide: true });
  };
  add('Foundation_Main', [0, 0, 0], 'Dark stone grey', 'Concrete');
  add('Wall_Front_Left', [-4, 4, -6], 'Beige', 'Brick');
  add('Wall_Front_Right', [4, 4, -6], 'Beige', 'Brick');
  add('Wall_Back', [0, 4, 6], 'Beige', 'Brick');
  add('Wall_Left', [-6, 4, 0], 'Beige', 'Brick');
  add('Wall_Right', [6, 4, 0], 'Beige', 'Brick');
  add('Roof_Left_Slope', [-3, 9, 0], 'Dark stone grey', 'Slate');
  add('Roof_Right_Slope', [3, 9, 0], 'Dark stone grey', 'Slate');
  add('Door_Main', [0, 3, -6.5], 'Brown', 'Wood');
  for (let n = 1; n <= 4; n++) {
    add('Window_0' + n + '_Frame', [-5 + n * 2.5, 5, n % 2 ? -6.4 : 6.4], 'White', 'Wood');
    add('Window_0' + n + '_Glass', [-5 + n * 2.5, 5, n % 2 ? -6.6 : 6.6], 'Pastel blue', 'Glass');
  }
  add('Porch_Floor', [0, 1, -9], 'Brown', 'WoodPlanks');
  add('Porch_Column_01', [-3, 3, -9], 'White', 'Wood');
  add('Porch_Column_02', [3, 3, -9], 'White', 'Wood');
  add('Porch_Step_01', [0, 0.5, -11], 'Light stone grey', 'Concrete');
  add('Porch_Step_02', [0, 0.25, -12], 'Light stone grey', 'Concrete');
  for (let i = objects.length; i < 45; i++) {
    const x = (i % 7) * 2 - 6;
    const y = 1 + (i % 5) * 2;
    const z = (i % 3) * 5 - 5;
    add('Trim_Detail_' + String(i).padStart(2, '0'), [x, y, z], i % 2 ? 'Brown' : 'White', i % 2 ? 'Wood' : 'Metal');
  }
  return [{ type: 'CREATE_MODEL_BLUEPRINT', name: 'Test_House', parent: 'Workspace', objects }];
}


test('animal model requests receive strict 3D silhouette validation', () => {
  assert.equal(isComplexGeometryRequest('Crea un perro low-poly para mi juego'), true);
  const objects = [
    ['Body_Main','Block',[0,3,0],[4,2,2],'Brown'],
    ['Head_Main','Ball',[0,4.5,-1.4],[2,2,2],'Brown'],
    ['Muzzle_Main','Ball',[0,4,-2.3],[1.1,0.8,0.8],'Beige'],
    ['Ear_Left','Wedge',[-0.8,5.4,-1.2],[0.7,1,0.6],'Brown'],
    ['Ear_Right','Wedge',[0.8,5.4,-1.2],[0.7,1,0.6],'Brown'],
    ['Leg_Front_Left','Cylinder',[-1.2,1.2,-0.6],[0.7,2,0.7],'Brown'],
    ['Leg_Front_Right','Cylinder',[1.2,1.2,-0.6],[0.7,2,0.7],'Brown'],
    ['Leg_Back_Left','Cylinder',[-1.2,1.2,0.8],[0.7,2,0.7],'Brown'],
    ['Leg_Back_Right','Cylinder',[1.2,1.2,0.8],[0.7,2,0.7],'Brown'],
    ['Tail_Main','Wedge',[0,3.8,1.6],[0.6,1.2,1.2],'Brown'],
    ['Eye_Left','Ball',[-0.45,4.8,-2.1],[0.2,0.2,0.1],'Black'],
    ['Eye_Right','Ball',[0.45,4.8,-2.1],[0.2,0.2,0.1],'Black'],
    ['Paw_FL','Block',[-1.2,0.2,-0.6],[0.9,0.4,0.9],'Dark stone grey'],
    ['Paw_FR','Block',[1.2,0.2,-0.6],[0.9,0.4,0.9],'Dark stone grey']
  ].map(([name,shape,position,size,color])=>({name,shape,position,size,color,material:'SmoothPlastic',rotation:[0,0,0]}));
  const report=analyzeActionGeometry([{type:'CREATE_MODEL_BLUEPRINT',name:'LowPolyDog',objects}], 'Crea un perro low-poly para mi juego');
  assert.equal(report.length,1);
  assert.deepEqual(report[0].issues,[]);
  assert.ok(report[0].distinctShapes >= 2);
});

test('house blueprint passes minimum architecture and visual checks', () => {
  const report = analyzeActionGeometry(makeHouse(), 'Construye una casa');
  assert.equal(report.length, 1);
  assert.deepEqual(report[0].issues, []);
  assert.ok(report[0].partCount >= 45);
  assert.equal(report[0].houseRoles.windowGroups, 4);
});

test('complex visible models are rejected if even one piece has no explicit color', () => {
  const actions = makeHouse(); actions[0].objects[0].color = '';
  const report = analyzeActionGeometry(actions, 'Construye una casa');
  assert.ok(report[0].issues.some(issue => issue.includes('no tienen color explícito')));
});

test('complex visible models are rejected if a piece has no explicit material', () => {
  const actions = makeHouse(); actions[0].objects[0].material = '';
  const report = analyzeActionGeometry(actions, 'Construye una casa');
  assert.ok(report[0].issues.some(issue => issue.includes('no tienen material explícito')));
});

test('house request is rejected if no model blueprint is generated', () => {
  const report = analyzeActionGeometry([], 'Construye una casa');
  assert.ok(report[0].issues.some(issue => issue.includes('no generó ninguna acción')));
});

test('strict geometry QA is not applied to incremental edits of an existing house', () => {
  assert.equal(isComplexGeometryRequest('Cambia el color de la casa'), false);
  assert.equal(isComplexGeometryRequest('Añade dos ventanas a la casa'), false);
  assert.equal(isComplexGeometryRequest('Quiero que la casa tenga una piscina'), false);
  assert.equal(isComplexGeometryRequest('Haz que la casa sea azul'), false);
});

test('strict geometry QA remains active for a complete house build with requested details', () => {
  assert.equal(isComplexGeometryRequest('Construye una casa moderna y añade un jardín'), true);
  assert.equal(isComplexGeometryRequest('Quiero una casa pequeña'), true);
});

test('fast-lane MEGA BUILD always receives one semantic QA review', () => {
  const { getConfiguredQaPasses } = require('../mega-ai');
  assert.equal(getConfiguredQaPasses({
    fastSpecialist: 'mega-build', newGameCreation: false, tier: null,
    isDirector: false, actionCount: 1
  }), 1);
});

test('other fast-lane specialists keep their lightweight path', () => {
  const { getConfiguredQaPasses } = require('../mega-ai');
  assert.equal(getConfiguredQaPasses({
    fastSpecialist: 'mega-scripting', newGameCreation: false, tier: null,
    isDirector: false, actionCount: 1
  }), 0);
});

test('multi-specialist and full-game plans retain configured QA passes', () => {
  const { getConfiguredQaPasses } = require('../mega-ai');
  assert.equal(getConfiguredQaPasses({
    fastSpecialist: '', newGameCreation: true, tier: null,
    isDirector: true, actionCount: 2
  }), 1);
  assert.equal(getConfiguredQaPasses({
    fastSpecialist: '', newGameCreation: false, tier: { qaPasses: 2 },
    isDirector: true, actionCount: 2
  }), 2);
});


test('ordinary model blueprints receive baseline geometry validation without complex-object thresholds', () => {
  const actions = [{
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Platform',
    parent: 'Workspace',
    objects: [
      {name:'Platform_Main',shape:'Block',size:[20,1,20],position:[0,0,0],rotation:[0,0,0],color:'Bright blue',material:'SmoothPlastic'}
    ]
  }];
  const report = analyzeActionGeometry(actions, 'Crea una plataforma cuadrada de 20x1x20 studs, azul.');
  assert.equal(report.length, 1);
  assert.deepEqual(report[0].issues, []);
  assert.equal(isComplexGeometryRequest('Crea una plataforma cuadrada de 20x1x20 studs, azul.'), false);
});

test('ordinary model blueprints reject malformed dimensions and missing visual decisions', () => {
  const actions = [{
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Platform',
    parent: 'Workspace',
    objects: [
      {name:'Platform_Main',shape:'Block',size:[20,0,20],position:[0,0,0],rotation:[0,0,0],material:'SmoothPlastic'}
    ]
  }];
  const report = analyzeActionGeometry(actions, 'Crea una plataforma cuadrada.');
  assert.ok(report[0].issues.some(issue => issue.includes('tamaños XYZ')));
  assert.ok(report[0].issues.some(issue => issue.includes('no tienen color explícito')));
});


test('incremental edits to a house use baseline checks without full-house requirements', () => {
  const actions = [{
    type: 'CREATE_MODEL_BLUEPRINT',
    name: 'Window_Added',
    parent: 'Workspace',
    objects: [{
      name: 'Window_01_Glass',
      shape: 'Block',
      size: [2, 2, 0.2],
      position: [0, 5, 0],
      rotation: [0, 0, 0],
      color: 'Pastel blue',
      material: 'Glass'
    }]
  }];
  const report = analyzeActionGeometry(actions, 'Añade una ventana a la casa');
  assert.equal(report.length, 1);
  assert.deepEqual(report[0].issues, []);
});
