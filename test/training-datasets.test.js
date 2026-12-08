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
  assert.equal(total, 16);
});
