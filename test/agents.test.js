'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { AGENTS, GLOBAL_VISUAL_RULE, GLOBAL_TOOLBOX_RULE, GLOBAL_ENGINEERING_PLAYBOOK, getAgent, getAgentSystemInstructions, listAgents, agents } = require('../agents');

test('registers every MEGA specialist', () => {
  for (const id of ['mega-chat', 'mega-director', 'mega-build', 'mega-scripting', 'mega-ui', 'mega-fx', 'mega-gameplay', 'qa']) {
    assert.ok(getAgent(id), 'missing agent ' + id);
    assert.ok(getAgentSystemInstructions(id).length > 100);
  }
  assert.equal(listAgents().length, 8);
});

test('all agents inherit strict visual and truthful Toolbox contracts', () => {
  for (const id of Object.keys(AGENTS)) {
    const prompt = getAgentSystemInstructions(id);
    assert.match(prompt, /color deliberada/i);
    assert.match(prompt, /BLOQUEO UNIVERSAL DE COLOR/i, id + ' must inherit the mandatory color gate');
    assert.match(prompt, /PUERTA DE SALIDA CROMÁTICA/i, id + ' must inherit the per-element color audit');
    assert.match(prompt, /inventes IDs/i);
    assert.match(prompt, /no la simules/i);
  }
  assert.match(GLOBAL_VISUAL_RULE, /No uses azul por defecto para todo/i);
  assert.match(GLOBAL_VISUAL_RULE, /studs nativos en TopSurface/i);
  assert.match(GLOBAL_VISUAL_RULE, /Cada objeto visual debe tener una decisión de color deliberada/i);
  assert.match(GLOBAL_TOOLBOX_RULE, /No existe una acción general de búsqueda Toolbox/i);
});

test('MEGA BUILD contract prioritizes real architecture and asset integration', () => {
  const prompt = getAgentSystemInstructions('mega-build');
  assert.match(prompt, /bounding box/i);
  assert.match(prompt, /subensambles funcionales/i);
  assert.match(prompt, /varias vistas/i);
  assert.match(prompt, /escala, orientación, pivote/i);
  assert.match(prompt, /estética Roblox clásica STUDS/i);
  assert.match(prompt, /TopSurface e inlets/i);
  assert.match(prompt, /color y material explícitos/i);
});

test('MEGA VFX contract uses a real BasePart target for light rigs and highlights', () => {
  const prompt = getAgentSystemInstructions('mega-fx');
  assert.match(prompt, /CREATE_LIGHT_RIG/);
  assert.match(prompt, /target es obligatorio/i);
  assert.match(prompt, /parent NO sustituye a target/i);
  assert.match(prompt, /CREATE_HIGHLIGHT/);
});

test('MEGA GAMEPLAY contract covers full loops, balance and exploit prevention', () => {
  const prompt = getAgentSystemInstructions('mega-gameplay');
  assert.match(prompt, /core loop completo/i);
  assert.match(prompt, /recompensas duplicadas/i);
  assert.match(prompt, /economía y progresión/i);
  assert.match(prompt, /multiplicativ/i);
  assert.match(prompt, /sistema completo mínimo/i);
});

test('MEGA SCRIPTING handles jump rewards without inventing physical gameplay objects', () => {
  const prompt = getAgentSystemInstructions('mega-scripting');
  assert.match(prompt, /RECOMPENSA POR SALTO/i);
  assert.match(prompt, /HumanoidStateType[.]Jumping/i);
  assert.match(prompt, /exactamente una recompensa por salto/i);
  assert.match(prompt, /no crees objetos físicos como trampolines/i);
  assert.match(prompt, /ni agregues monedas, UI o mecánicas extra/i);
});

test('MEGA UI contract covers responsive layouts, visual states and real interactions', () => {
  const prompt = getAgentSystemInstructions('mega-ui');
  assert.match(prompt, /sistema visual coherente/i);
  assert.match(prompt, /móvil y escritorio/i);
  assert.match(prompt, /contrato de cada botón/i);
  assert.match(prompt, /estética Roblox clásica STUDS/i);
  assert.match(prompt, /style.studs=true/i);
  assert.match(prompt, /color por rol/i);
});

test('MEGA DIRECTOR contract guarantees requirement-level specialist coverage', () => {
  const prompt = getAgentSystemInstructions('mega-director');
  assert.match(prompt, /requisitos atómicos/i);
  assert.match(prompt, /matriz de cobertura requisito/i);
  assert.match(prompt, /no como bloqueo de especialidad/i);
});

test('agent modules expose stable specialist ids', () => {
  assert.equal(agents.build.id, 'mega-build');
  assert.equal(agents.scripting.id, 'mega-scripting');
  assert.equal(agents.ui.id, 'mega-ui');
  assert.equal(agents.fx.id, 'mega-fx');
  assert.equal(agents.gameplay.id, 'mega-gameplay');
  assert.equal(agents.qa.id, 'qa');
});

test('every MEGA agent receives a production playbook with concrete role-specific gates', () => {
  const roles = {
    'mega-chat': /CLASIFICA PRIMERO CONVERSACIÓN/i,
    'mega-director': /registro de requisitos R1/i,
    'mega-build': /CONTROL GEOMÉTRICO/i,
    'mega-scripting': /ROBUSTEZ/i,
    'mega-ui': /INTERACCIÓN FUNCIONAL/i,
    'mega-fx': /propósito perceptivo/i,
    'mega-gameplay': /BALANCE/i,
    'qa': /PUERTAS DE CALIDAD/i
  };
  for (const [id, marker] of Object.entries(roles)) {
    const prompt = getAgentSystemInstructions(id);
    assert.match(prompt, /ESTÁNDAR DE PRODUCCIÓN MEGA/i, id);
    assert.match(prompt, marker, id);
    assert.ok(prompt.length > 3000, id + ' should receive a substantive role playbook');
  }
});

test('Toolbox playbook permits only explicit verified IDs and forbids invented asset identifiers', () => {
  assert.match(GLOBAL_TOOLBOX_RULE, /IMPORT_TOOLBOX_ASSET/i);
  assert.match(GLOBAL_TOOLBOX_RULE, /no inventes IDs/i);
  assert.match(GLOBAL_TOOLBOX_RULE, /No existe una acción general de búsqueda Toolbox/i);
});

test('the shared production standard requires fidelity, contracts and evidence separation', () => {
  assert.match(GLOBAL_ENGINEERING_PLAYBOOK, /FIDELIDAD/i);
  assert.match(GLOBAL_ENGINEERING_PLAYBOOK, /CONTRATOS/i);
  assert.match(GLOBAL_ENGINEERING_PLAYBOOK, /EVIDENCIA/i);
  assert.match(GLOBAL_ENGINEERING_PLAYBOOK, /No confundas razonamiento/i);
});

test('evaluation dataset covers all eight MEGA agents with measurable criteria', () => {
  const datasetPath = path.join(__dirname, '..', 'eval', 'mega-agent-benchmarks.json');
  const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'));
  const covered = new Set(dataset.cases.map(item => item.agent));
  assert.equal(dataset.cases.length, 8);
  for (const id of Object.keys(AGENTS)) assert.ok(covered.has(id), 'missing benchmark for ' + id);
  for (const item of dataset.cases) {
    assert.ok(item.id && item.prompt);
    assert.ok(item.expected.length >= 3);
    assert.ok(item.must_not.length >= 2);
  }
  assert.match(dataset.purpose, /no representan entrenamiento de pesos/i);
});

test('unknown agent does not silently inherit another specialist', () => {
  assert.equal(getAgent('mega-unknown'), null);
  assert.equal(getAgentSystemInstructions('mega-unknown'), '');
});


test('all MEGA specialists inherit measurable self-review and evidence separation', () => {
  for (const id of Object.keys(AGENTS)) {
    const prompt = getAgentSystemInstructions(id);
    assert.match(prompt, /CICLO DE AUTORREVISIÓN OBLIGATORIO/i);
    assert.match(prompt, /puntúa internamente/i);
    assert.match(prompt, /no conviertas una capacidad reportada en evidencia de ejecución/i);
  }
});

test('all specialists receive a dedicated execution gate for their exact domain', () => {
  const markers = {
    'mega-chat': /PUERTA CHAT/i,
    'mega-director': /PUERTA DIRECTOR/i,
    'mega-build': /PUERTA BUILD/i,
    'mega-scripting': /PUERTA SCRIPTING/i,
    'mega-ui': /PUERTA UI/i,
    'mega-fx': /PUERTA VFX/i,
    'mega-gameplay': /PUERTA GAMEPLAY/i,
    'qa': /PUERTA QA/i
  };
  for (const [id, marker] of Object.entries(markers)) {
    assert.match(getAgentSystemInstructions(id), marker, id);
  }
});
