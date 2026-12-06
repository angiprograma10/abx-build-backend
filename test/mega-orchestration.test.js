'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isIntegratedProgressionRequest, inferFastSpecialist, buildIntegratedProgressionTasks, inferRequiredSpecialists, buildRequiredSpecialistTasks } = require('../mega-ai');

test('routes step rewards with doubling upgrades through the multi-agent director', () => {
  const request = 'Haz que por cada paso que dé gano +1 coin y puedo mejorar la cantidad de pasos que dé x2 con un coste de 5 coins cada mejora que se va duplicando';
  assert.equal(isIntegratedProgressionRequest(request), true);
  assert.equal(inferFastSpecialist(request), '');
});

test('keeps a simple isolated reward request on the scripting fast lane', () => {
  assert.equal(isIntegratedProgressionRequest('Cada salto me da 5 coins'), false);
  assert.equal(inferFastSpecialist('Cada salto me da 5 coins'), 'mega-scripting');
});

test('does not route unrelated UI or construction requests as progression systems', () => {
  assert.equal(isIntegratedProgressionRequest('Construye una casa con techo de studs'), false);
  assert.equal(isIntegratedProgressionRequest('Crea una tienda con botones y tarjetas'), false);
});

test('integrated progression always coordinates gameplay, scripting and UI', () => {
  const tasks = buildIntegratedProgressionTasks([]);
  assert.deepEqual(tasks.map(task => task.specialist), ['mega-gameplay', 'mega-scripting', 'mega-ui']);
  assert.deepEqual(tasks[0].dependsOn, []);
  assert.deepEqual(tasks[1].dependsOn, ['mega-gameplay']);
  assert.deepEqual(tasks[2].dependsOn, ['mega-gameplay']);
});

test('UI and scripting can run concurrently after the gameplay contract', () => {
  const tasks = buildIntegratedProgressionTasks([]);
  assert.deepEqual(tasks[1].dependsOn, tasks[2].dependsOn);
});

test('detects cross-discipline work even when a specialist model was selected', () => {
  const request = 'Construye una casa, programa el sistema de monedas, crea un HUD con botones y añade efectos de iluminación';
  assert.deepEqual(inferRequiredSpecialists(request), [
    'mega-build', 'mega-gameplay', 'mega-scripting', 'mega-ui', 'mega-fx'
  ]);
});

test('does not force a team for a truly single-discipline build request', () => {
  assert.deepEqual(inferRequiredSpecialists('Construye una casa de madera con techo rojo'), ['mega-build']);
});

test('routes a currency upgrade mechanic to gameplay, scripting and UI', () => {
  const request = 'Cada paso me da +1 coin y puedo comprar una mejora x2 con coste duplicado';
  const specialists = inferRequiredSpecialists(request);
  assert.ok(specialists.includes('mega-gameplay'));
  assert.ok(specialists.includes('mega-scripting'));
  assert.ok(specialists.includes('mega-ui'));
});


test('builds a staged parallel team for multi-domain requests', () => {
  const tasks = buildRequiredSpecialistTasks([
    'mega-build', 'mega-gameplay', 'mega-scripting', 'mega-ui', 'mega-fx'
  ]);
  const byId = Object.fromEntries(tasks.map(task => [task.specialist, task]));
  assert.deepEqual(byId['mega-build'].dependsOn, []);
  assert.deepEqual(byId['mega-gameplay'].dependsOn, []);
  assert.deepEqual(byId['mega-scripting'].dependsOn, ['mega-gameplay']);
  assert.deepEqual(byId['mega-ui'].dependsOn, ['mega-gameplay']);
  assert.deepEqual(byId['mega-fx'].dependsOn, ['mega-build', 'mega-gameplay']);
});

test('retains the Director task descriptions while enforcing safe dependencies', () => {
  const tasks = buildRequiredSpecialistTasks(
    ['mega-gameplay', 'mega-scripting', 'mega-ui'],
    [
      { specialist: 'mega-gameplay', task: 'R1: fórmula y estados', dependsOn: [] },
      { specialist: 'mega-scripting', task: 'R2: scripts', dependsOn: [] },
      { specialist: 'mega-ui', task: 'R3: HUD', dependsOn: [] }
    ]
  );
  assert.equal(tasks[0].task, 'R1: fórmula y estados');
  assert.equal(tasks[1].task, 'R2: scripts');
  assert.equal(tasks[2].task, 'R3: HUD');
  assert.deepEqual(tasks[1].dependsOn, ['mega-gameplay']);
  assert.deepEqual(tasks[2].dependsOn, ['mega-gameplay']);
});
