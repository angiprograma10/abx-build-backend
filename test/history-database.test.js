'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ownerHash, normalizeMessages, normalizeStudioFeedback, isConfigured, normalizeDatabaseConnectionString } = require('../database');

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
  assert.equal(rows.length, 50);
  assert.equal(rows[0].content.length, 4000);
  assert.equal(rows[49].content.length, 4000);
});

test('history database configuration is explicit', () => {
  assert.equal(typeof isConfigured(), 'boolean');
});

test('Render external PostgreSQL SSL modes stay strict and do not trigger legacy-mode warnings', () => {
  assert.equal(
    normalizeDatabaseConnectionString('postgres://user:pass@db.render.com/app?sslmode=require'),
    'postgres://user:pass@db.render.com/app?sslmode=verify-full'
  );
  assert.equal(
    normalizeDatabaseConnectionString('postgres://user:pass@db.render.com/app?sslmode=verify-ca&application_name=MEGA'),
    'postgres://user:pass@db.render.com/app?sslmode=verify-full&application_name=MEGA'
  );
  assert.equal(
    normalizeDatabaseConnectionString('postgres://user:pass@internal-host/app'),
    'postgres://user:pass@internal-host/app'
  );
  assert.equal(
    normalizeDatabaseConnectionString('postgres://user:pass@db.render.com/app?sslmode=disable'),
    'postgres://user:pass@db.render.com/app?sslmode=disable'
  );
});

test('MEGA Studio feedback accepts only bounded action outcomes', () => {
  assert.deepEqual(
    normalizeStudioFeedback({ status: 'applied', actionType: 'create_part' }),
    { status: 'applied', actionType: 'CREATE_PART' }
  );
  assert.throws(
    () => normalizeStudioFeedback({ status: 'unknown', actionType: 'CREATE_PART' }),
    /Estado de resultado/
  );
  assert.throws(
    () => normalizeStudioFeedback({ status: 'failed', actionType: 'create part' }),
    /Tipo de acción/
  );
});
