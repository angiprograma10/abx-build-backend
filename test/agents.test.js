'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { AGENTS, GLOBAL_VISUAL_RULE, getAgent, getAgentSystemInstructions, listAgents, agents } = require('../agents');

test('registers every MEGA specialist', () => {
  for (const id of ['mega-chat', 'mega-director', 'mega-build', 'mega-scripting', 'mega-ui', 'mega-fx', 'mega-gameplay', 'qa']) {
    assert.ok(getAgent(id), 'missing agent ' + id);
    assert.ok(getAgentSystemInstructions(id).length > 100);
  }
  assert.equal(listAgents().length, 8);
});

test('all visual specialists inherit mandatory color guidance', () => {
  for (const id of ['mega-build', 'mega-ui', 'mega-fx']) {
    assert.match(getAgentSystemInstructions(id), /color explícito y deliberado/i);
    assert.match(getAgentSystemInstructions(id), /paleta coherente/i);
  }
  assert.match(GLOBAL_VISUAL_RULE, /color explícito/i);
});

test('agent modules expose stable specialist ids', () => {
  assert.equal(agents.build.id, 'mega-build');
  assert.equal(agents.scripting.id, 'mega-scripting');
  assert.equal(agents.ui.id, 'mega-ui');
  assert.equal(agents.fx.id, 'mega-fx');
  assert.equal(agents.gameplay.id, 'mega-gameplay');
  assert.equal(agents.qa.id, 'qa');
});

test('unknown agent does not silently inherit another specialist', () => {
  assert.equal(getAgent('mega-unknown'), null);
  assert.equal(getAgentSystemInstructions('mega-unknown'), '');
});
