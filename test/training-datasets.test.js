'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validateAction } = require('../server');

const root = path.join(__dirname, '..', 'training');
const files = fs.readdirSync(root).filter(name => /^mega-.*-professional-v1\.jsonl$/.test(name));

test('MEGA has one professional seed dataset per specialist', () => {
  assert.equal(files.length, 8);
});

test('professional MEGA JSONL examples follow the schema and supported plugin action contract', () => {
  let total = 0;
  const ids = new Set();
  for (const file of files) {
    const lines = fs.readFileSync(path.join(root, file), 'utf8').split(/\r?\n/).filter(Boolean);
    assert.ok(lines.length >= 2, file);
    for (const [index, line] of lines.entries()) {
      const row = JSON.parse(line);
      total += 1;
      assert.ok(['mega-chat','mega-director','mega-build','mega-scripting','mega-ui','mega-fx','mega-gameplay','qa'].includes(row.specialist), file);
      assert.equal(row.verified, false, 'seed examples require human review before training');
      assert.ok(typeof row.license === 'string' && row.license.length > 0);
      assert.ok(typeof row.source_id === 'string' && !ids.has(row.source_id));
      ids.add(row.source_id);
      assert.ok(Array.isArray(row.messages) && row.messages.length >= 2);
      const last = row.messages[row.messages.length - 1];
      assert.equal(last.role, 'assistant');
      const answer = JSON.parse(last.content);
      assert.equal(typeof answer.reply, 'string');
      if (row.specialist === 'mega-director') {
        assert.ok(Array.isArray(answer.tasks));
      } else {
        assert.ok(Array.isArray(answer.actions));
        for (const action of answer.actions) {
          assert.ok(validateAction(action), `${file} line ${index + 1}: invalid action ${action.type}`);
        }
      }
    }
  }
  assert.equal(total, 32);
});

test('reasoning v2 seed pack covers all eight agents and remains excluded from training', () => {
  const file = path.join(root, 'mega-reasoning-seeds-v2.jsonl');
  const lines = fs.readFileSync(file, 'utf8').split(/\\r?\\n/).filter(Boolean);
  assert.equal(lines.length, 8);
  const seen = new Set();
  const specialists = new Set();

  for (const [index, line] of lines.entries()) {
    const row = JSON.parse(line);
    assert.equal(row.verified, false, 'new reasoning seeds require human verification');
    assert.equal(row.license, 'CC0-1.0; ejemplo original sintético redactado para MEGA');
    assert.ok(row.source_id && !seen.has(row.source_id));
    seen.add(row.source_id);
    specialists.add(row.specialist);
    assert.ok(Array.isArray(row.messages) && row.messages.length === 3);
    assert.equal(row.messages[0].role, 'system');
    assert.equal(row.messages[1].role, 'user');
    assert.equal(row.messages[2].role, 'assistant');

    const answer = JSON.parse(row.messages[2].content);
    assert.equal(typeof answer.reply, 'string');
    if (row.specialist === 'mega-director') {
      assert.ok(Array.isArray(answer.tasks));
    } else {
      assert.ok(Array.isArray(answer.actions));
      for (const action of answer.actions) {
        assert.ok(validateAction(action), 'v2 seed line ' + (index + 1) + ': invalid ' + action.type);
      }
    }
  }

  assert.deepEqual([...specialists].sort(), [
    'mega-build', 'mega-chat', 'mega-director', 'mega-fx',
    'mega-gameplay', 'mega-scripting', 'mega-ui', 'qa'
  ]);
});
