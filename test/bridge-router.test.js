'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { READ_ONLY_TOOLS } = require('../agents/bridge-router');

test('el puente inicial solo expone herramientas MCP de lectura', () => {
  assert.equal(READ_ONLY_TOOLS.has('list_roblox_studios'), true);
  assert.equal(READ_ONLY_TOOLS.has('script_read'), true);
  assert.equal(READ_ONLY_TOOLS.has('screen_capture'), true);
  assert.equal(READ_ONLY_TOOLS.has('multi_edit'), false);
  assert.equal(READ_ONLY_TOOLS.has('execute_luau'), false);
  assert.equal(READ_ONLY_TOOLS.has('save_place'), false);
  assert.equal(READ_ONLY_TOOLS.has('close_place'), false);
});
