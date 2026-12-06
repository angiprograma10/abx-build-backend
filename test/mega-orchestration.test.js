'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isIntegratedProgressionRequest, inferFastSpecialist, buildIntegratedProgressionTasks } = require('../mega-ai');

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
