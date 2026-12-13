'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AGENTS,
  AGENT_REASONING_PROTOCOLS,
  GLOBAL_REASONING_PROTOCOL,
  getAgentSystemInstructions
} = require('../agents');
const { getMegaTier } = require('../mega-ai');

const AGENT_MARKERS = {
  'mega-chat': /MÉTODO DE MEGA CHAT/,
  'mega-director': /MÉTODO DE MEGA DIRECTOR/,
  'mega-build': /MÉTODO DE MEGA BUILD/,
  'mega-scripting': /MÉTODO DE MEGA SCRIPTING/,
  'mega-ui': /MÉTODO DE MEGA UI/,
  'mega-fx': /MÉTODO DE MEGA VFX/,
  'mega-gameplay': /MÉTODO DE MEGA GAMEPLAY/,
  'qa': /MÉTODO DE MEGA QA/
};

test('every registered MEGA agent receives the shared reasoning core', () => {
  assert.match(GLOBAL_REASONING_PROTOCOL, /ETAPA 1 — INTENCIÓN/);
  assert.match(GLOBAL_REASONING_PROTOCOL, /ETAPA 8 — CORRECCIÓN Y CIERRE/);
  assert.match(GLOBAL_REASONING_PROTOCOL, /CRÍTICA ADVERSARIAL/);
  assert.match(GLOBAL_REASONING_PROTOCOL, /REGLA DE EVIDENCIA/);
  assert.match(GLOBAL_REASONING_PROTOCOL, /No reveles deliberación privada/);

  for (const id of Object.keys(AGENTS)) {
    const prompt = getAgentSystemInstructions(id);
    assert.match(prompt, /MEGA REASONING CORE — PROTOCOLO COGNITIVO COMPARTIDO v3/, id);
    assert.match(prompt, AGENT_MARKERS[id], id);
    assert.ok(prompt.length > 4500, id + ' must receive the shared and specialist reasoning standards');
  }
});

test('each specialist has a distinct and substantive reasoning method', () => {
  assert.equal(Object.keys(AGENT_REASONING_PROTOCOLS).length, 8);
  const uniqueProtocols = new Set(Object.values(AGENT_REASONING_PROTOCOLS));
  assert.equal(uniqueProtocols.size, 8);
  for (const [id, protocol] of Object.entries(AGENT_REASONING_PROTOCOLS)) {
    assert.ok(protocol.length > 450, id);
    assert.match(protocol, /MÉTODO DE MEGA/);
  }
});

test('MEGA Lite inherits Lite 3.5 work depth while remaining free and preserving its latency profile', () => {
  const lite = getMegaTier('mega-lite');
  const lite2 = getMegaTier('mega-lite-2');
  const lite35 = getMegaTier('mega-lite-3-5');

  assert.equal(lite.requiresPaidPlan, false);
  assert.equal(lite2.requiresPaidPlan, false);
  assert.equal(lite35.requiresPaidPlan, false);
  assert.match(lite.instruction, /RAZONAMIENTO PRECISO Y EFICIENTE/);
  assert.match(lite.instruction, /LITE 3\.5/);
  assert.match(lite2.instruction, /RAZONAMIENTO DE INGENIERÍA/);
  assert.match(lite35.instruction, /RAZONAMIENTO DE ARQUITECTO Y EQUIPO/);
  assert.equal(lite.maxTasks, lite35.maxTasks);
  assert.equal(lite.maxActions, lite35.maxActions);
  assert.equal(lite.specialistTokens, lite35.specialistTokens);
  assert.equal(lite.qaPasses, 1);
  assert.equal(lite2.qaPasses, 1);
  assert.equal(lite35.qaPasses, 2);
});

test('the reasoning protocol protects scope, plugin contracts and evidence honesty', () => {
  for (const id of Object.keys(AGENTS)) {
    const prompt = getAgentSystemInstructions(id);
    assert.match(prompt, /NO HACER/);
    assert.match(prompt, /Cada acción debe justificarse/);
    assert.match(prompt, /Play Test real/);
  }
});
