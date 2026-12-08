'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ownerHash, normalizeMessages, isConfigured } = require('../database');

test('MEGA history derives a stable, non-reversible owner key', () => {
  const clientId = 'angiblox-mega-client-id-123456';
  const first = ownerHash(clientId);
  assert.equal(first, ownerHash(clientId));
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, clientId);
  assert.throws(() => ownerHash('short'), /inválido/i);
});

test('MEGA history accepts only user and assistant messages', () => {
  const rows = normalizeMessages([
    { role: 'user', content: '  Construye una casa  ' },
    { role: 'model', content: '  Plan preparado  ' }
  ]);
  assert.deepEqual(rows, [
    { role: 'user', content: 'Construye una casa' },
    { role: 'assistant', content: 'Plan preparado' }
  ]);
  assert.throws(() => normalizeMessages([{ role: 'system', content: 'No permitido' }]), /Rol de mensaje inválido/);
  assert.throws(() => normalizeMessages([{ role: 'user', content: '  ' }]), /Mensaje vacío/);
});

test('MEGA history enforces bounded message count and content size', () => {
  const rows = normalizeMessages(Array.from({ length: 100 }, (_, index) => ({
    role: 'user',
    content: 'x'.repeat(9000) + index
  })));
  assert.equal(rows.length, 80);
  assert.equal(rows[0].content.length, 8000);
  assert.equal(rows[79].content.length, 8000);
});

test('history database configuration is explicit', () => {
  assert.equal(typeof isConfigured(), 'boolean');
});
