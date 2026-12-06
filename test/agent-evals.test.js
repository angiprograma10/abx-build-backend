'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const benchmark = require('../evals/mega-agent-benchmarks.json');

test('MEGA specialist benchmark covers every registered agent', () => {
  const agents = new Set(benchmark.cases.map(item => item.agent));
  for (const agent of ['mega-chat', 'mega-director', 'mega-build', 'mega-scripting', 'mega-ui', 'mega-fx', 'mega-gameplay', 'qa']) {
    assert.ok(agents.has(agent), 'missing benchmark coverage for ' + agent);
  }
});

test('benchmark cases require positive and negative quality evidence', () => {
  assert.ok(benchmark.cases.length >= 10);
  for (const item of benchmark.cases) {
    assert.ok(item.id && item.prompt && item.agent);
    assert.ok(Array.isArray(item.mustCover) && item.mustCover.length >= 2);
    assert.ok(Array.isArray(item.mustNot) && item.mustNot.length >= 1);
  }
});

test('benchmark scoring makes critical failures non-compensatory', () => {
  assert.equal(benchmark.scoring.nonCompensatory, true);
  for (const critical of ['intent_fidelity', 'requirement_coverage', 'plugin_contract', 'security']) {
    assert.ok(benchmark.scoring.critical.includes(critical));
  }
});

test('benchmark explicitly avoids claiming model-weight training', () => {
  assert.match(benchmark.purpose, /do not train Gemini weights/i);
});
