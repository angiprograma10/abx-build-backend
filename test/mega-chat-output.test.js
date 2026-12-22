'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseJsonContent,
  normalizeStructuredOutput,
  extractSafeChatReply,
  requestStructuredOutput
} = require('../mega-ai');

test('MEGA CHAT accepts its required reply/actions contract and always strips actions', () => {
  const result = normalizeStructuredOutput({
    reply: 'Aquí tienes la explicación.',
    actions: [{ type: 'CREATE_PART', properties: { name: 'Unexpected' } }]
  }, 'mega-chat');

  assert.equal(result.reply, 'Aquí tienes la explicación.');
  assert.deepEqual(result.actions, []);
});

test('MEGA CHAT rejects a flattened action/schema object instead of treating it as a chat reply', () => {
  const result = normalizeStructuredOutput({
    type: 'string',
    properties: { parent: 'Workspace' },
    parent: 'Workspace'
  }, 'mega-chat');

  assert.equal(result, null);
});

test('JSON parser accepts a valid MEGA CHAT response', () => {
  const result = parseJsonContent('{"reply":"Hola","actions":[]}');
  assert.deepEqual(result, { reply: 'Hola', actions: [] });
});

test('plain-text chat fallback accepts readable prose but rejects raw JSON/schema payloads', () => {
  assert.equal(extractSafeChatReply('La respuesta es que debes conectar el evento al servidor.'), 
    'La respuesta es que debes conectar el evento al servidor.');
  assert.equal(extractSafeChatReply('{"type":"string","properties":{"parent":"Workspace"}}'), '');
  assert.equal(extractSafeChatReply('```json\n{"reply":\n```'), '');
});

test('MEGA CHAT retries malformed JSON and returns a safe result instead of HTTP 502', async () => {
  let calls = 0;
  const result = await requestStructuredOutput({
    messages: [],
    roleId: 'mega-chat',
    maxAttempts: 3,
    invoke: async () => {
      calls += 1;
      return calls < 3
        ? '{"type":"string","properties":{"parent":"Workspace"}}'
        : 'Gemini no pudo devolver JSON, pero esta explicación sí es legible.';
    }
  });

  assert.equal(calls, 3);
  assert.equal(result.reply, 'Gemini no pudo devolver JSON, pero esta explicación sí es legible.');
  assert.deepEqual(result.actions, []);
  assert.equal(result.outputRecovered, 'plain-text');
});

test('MEGA CHAT falls back safely when every attempt is unusable', async () => {
  let calls = 0;
  const result = await requestStructuredOutput({
    messages: [],
    roleId: 'mega-chat',
    maxAttempts: 3,
    invoke: async () => {
      calls += 1;
      return '{"type":"string","properties":{"parent":"Workspace"}}';
    }
  });

  assert.equal(calls, 3);
  assert.deepEqual(result.actions, []);
  assert.equal(result.outputRecovered, 'safe-message');
  assert.match(result.reply, /No pude estructurar esa respuesta/);
});
