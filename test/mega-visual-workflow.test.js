'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mega = require('../mega-ai');

test('visual proposal workflow activates only for visual creation requests', () => {
  for (const prompt of [
    'Crea una casa moderna con ventanas y techo',
    'Construye un árbol grande estilo Roblox',
    'Diseña un HUD de monedas para móvil',
    'Modela un puente de madera',
    'Crea un mapa de obstáculos'
  ]) {
    assert.equal(mega.isVisualDesignRequest(prompt), true, prompt);
  }

  for (const prompt of [
    'Añade cinco monedas por cada salto',
    'Escribe un Script que valide las compras en servidor',
    'Corrige el RemoteEvent de la tienda',
    '¿Qué hace un ModuleScript?'
  ]) {
    assert.equal(mega.isVisualDesignRequest(prompt), false, prompt);
  }
});

test('all MEGA levels inherit one professional baseline before tier-specific upgrades', () => {
  const baseline = mega.MEGA_PROFESSIONAL_BASELINE;
  assert.equal(typeof baseline, 'string');
  assert.ok(baseline.length > 700);
  for (const responsibility of ['FIDELIDAD', 'ENTREGA COMPLETA', 'BUILD:', 'SCRIPTING:', 'UI:', 'VFX:', 'GAMEPLAY:', 'QA:', 'VELOCIDAD CON CALIDAD']) {
    assert.ok(baseline.includes(responsibility), responsibility);
  }

  const lite = mega.getMegaTier('mega-lite');
  const lite2 = mega.getMegaTier('mega-lite-2');
  const lite35 = mega.getMegaTier('mega-lite-3-5');
  assert.match(lite.instruction, /calidad profesional/i);
  assert.match(lite.instruction, /dos controles diferenciados/i);
  assert.ok(lite2.instruction.includes('UNA revisión consolidada con dos pasadas lógicas'));
  assert.match(lite35.instruction, /arquitecto y equipo/i);
  assert.ok(lite.specialistTokens > lite2.specialistTokens);
  assert.equal(lite.specialistTokens, lite35.specialistTokens);
  assert.equal(lite.maxActions, lite35.maxActions);
  assert.equal(lite.maxTasks, lite35.maxTasks);
});
