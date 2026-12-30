'use strict';
const crypto = require('crypto');
const express = require('express');

const PAIR_TTL_MS = 5 * 60 * 1000;
const SESSION_TTL_MS = 30 * 60 * 1000;
const MAX_PENDING_COMMANDS = 10;
const MAX_RESULT_CHARS = 2 * 1024 * 1024;
const RESULT_TTL_MS = 3 * 60 * 1000;
const READ_ONLY_TOOLS = new Set([
  'list_roblox_studios', 'get_studio_state', 'script_read',
  'script_search', 'script_grep', 'get_console_output', 'screen_capture'
]);

function hash(value) {
  return crypto.createHash('sha256').update(value).digest();
}
function safeEqualHash(candidate, expectedHash) {
  if (typeof candidate !== 'string' || !expectedHash) return false;
  const actual = hash(candidate);
  return actual.length === expectedHash.length && crypto.timingSafeEqual(actual, expectedHash);
}
function validBearer(req) {
  const match = (req.get('authorization') || '').match(/^Bearer ([A-Za-z0-9_-]{40,100})$/);
  return match ? match[1] : '';
}
function cleanObject(value, maxChars = 12000) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  let encoded;
  try { encoded = JSON.stringify(value); } catch { return null; }
  if (typeof encoded !== 'string' || encoded.length > maxChars) return null;
  return JSON.parse(encoded);
}

function createBridgeRouter({ rateLimit, validClientId }) {
  const router = express.Router();
  const pairings = new Map();
  const sessionsByClient = new Map();
  const sessionsById = new Map();

  function prune(now = Date.now()) {
    for (const [code, pairing] of pairings) if (now > pairing.expiresAt) pairings.delete(code);
    for (const [id, session] of sessionsById) {
      if (now - session.lastSeen > SESSION_TTL_MS) {
        sessionsById.delete(id);
        if (sessionsByClient.get(session.clientId) === id) sessionsByClient.delete(session.clientId);
      }
    }
  }
  function sessionFor(req) {
    prune();
    const token = validBearer(req);
    if (!token) return null;
    for (const session of sessionsById.values()) {
      if (safeEqualHash(token, session.tokenHash)) {
        session.lastSeen = Date.now();
        return session;
      }
    }
    return null;
  }

  router.post('/pair/start', rateLimit(10), (req, res) => {
    prune();
    const clientId = validClientId(req.body?.clientId);
    if (!clientId) return res.status(400).json({ ok: false, error: 'Perfil de MEGA inválido.' });
    const previousId = sessionsByClient.get(clientId);
    if (previousId) {
      sessionsById.delete(previousId);
      sessionsByClient.delete(clientId);
    }
    for (const [code, pairing] of pairings) if (pairing.clientId === clientId) pairings.delete(code);
    const code = crypto.randomBytes(8).toString('base64url').slice(0, 10);
    pairings.set(code, { clientId, expiresAt: Date.now() + PAIR_TTL_MS });
    return res.json({ ok: true, pairingCode: code, expiresInSeconds: 300 });
  });

  router.post('/pair/claim', rateLimit(10), (req, res) => {
    prune();
    const code = typeof req.body?.pairingCode === 'string' ? req.body.pairingCode.trim() : '';
    if (!/^[A-Za-z0-9_-]{10}$/.test(code)) {
      return res.status(400).json({ ok: false, error: 'Código de vinculación inválido.' });
    }
    const pairing = pairings.get(code);
    if (!pairing || Date.now() > pairing.expiresAt) {
      pairings.delete(code);
      return res.status(404).json({ ok: false, error: 'El código expiró o ya fue utilizado.' });
    }
    pairings.delete(code);
    const previousId = sessionsByClient.get(pairing.clientId);
    if (previousId) sessionsById.delete(previousId);
    const bridgeToken = crypto.randomBytes(32).toString('base64url');
    const id = crypto.randomUUID();
    const session = {
      id, clientId: pairing.clientId, tokenHash: hash(bridgeToken),
      createdAt: Date.now(), lastSeen: Date.now(), tools: [], queue: [], results: new Map()
    };
    sessionsById.set(id, session);
    sessionsByClient.set(pairing.clientId, id);
    return res.json({ ok: true, bridgeToken, connected: true });
  });

  router.get('/status', rateLimit(60), (req, res) => {
    prune();
    const clientId = validClientId(req.query?.clientId);
    if (!clientId) return res.status(400).json({ ok: false, error: 'Perfil de MEGA inválido.' });
    const id = sessionsByClient.get(clientId);
    const session = id ? sessionsById.get(id) : null;
    return res.json({
      ok: true, connected: Boolean(session),
      lastSeen: session ? new Date(session.lastSeen).toISOString() : null,
      tools: session ? session.tools : []
    });
  });

  router.post('/heartbeat', rateLimit(120), (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    const tools = Array.isArray(req.body?.tools)
      ? [...new Set(req.body.tools.filter(name => typeof name === 'string' && READ_ONLY_TOOLS.has(name)))]
      : [];
    session.tools = tools.slice(0, READ_ONLY_TOOLS.size);
    return res.json({ ok: true, connected: true, acceptedTools: session.tools.length });
  });

  router.post('/command', rateLimit(60), (req, res) => {
    prune();
    const clientId = validClientId(req.body?.clientId);
    const tool = typeof req.body?.tool === 'string' ? req.body.tool : '';
    const args = cleanObject(req.body?.args || {}, 12000);
    if (!clientId || !READ_ONLY_TOOLS.has(tool) || !args) {
      return res.status(400).json({ ok: false, error: 'Solicitud de herramienta no válida o no permitida.' });
    }
    if (tool !== 'list_roblox_studios' &&
        (typeof args.studio_id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(args.studio_id))) {
      return res.status(400).json({ ok: false, error: 'Selecciona una instancia de Studio válida.' });
    }
    const id = sessionsByClient.get(clientId);
    const session = id ? sessionsById.get(id) : null;
    if (!session) return res.status(409).json({ ok: false, error: 'El puente de Studio no está conectado.' });
    if (session.queue.length >= MAX_PENDING_COMMANDS) {
      return res.status(429).json({ ok: false, error: 'Hay demasiadas consultas pendientes.' });
    }
    const commandId = crypto.randomUUID();
    session.queue.push({ id: commandId, tool, args, createdAt: Date.now() });
    return res.json({ ok: true, queued: true, commandId });
  });

  router.get('/next', rateLimit(120), (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    return res.json({ ok: true, command: session.queue.shift() || null });
  });

  router.post('/result', rateLimit(120), (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    const commandId = typeof req.body?.commandId === 'string' ? req.body.commandId : '';
    const result = cleanObject(req.body?.result, MAX_RESULT_CHARS);
    if (!/^[0-9a-f-]{36}$/i.test(commandId) || !result) {
      return res.status(400).json({ ok: false, error: 'Resultado de herramienta inválido.' });
    }
    const now = Date.now();
    for (const [id, entry] of session.results) {
      if (now - entry.completedAt > RESULT_TTL_MS) session.results.delete(id);
    }
    session.results.set(commandId, { result, completedAt: now });
    while (session.results.size > 10) session.results.delete(session.results.keys().next().value);
    return res.json({ ok: true, stored: true });
  });

  router.get('/result/:commandId', rateLimit(90), (req, res) => {
    prune();
    const clientId = validClientId(req.query?.clientId);
    if (!clientId) return res.status(400).json({ ok: false, error: 'Perfil de MEGA inválido.' });
    const id = sessionsByClient.get(clientId);
    const session = id ? sessionsById.get(id) : null;
    if (!session) return res.status(409).json({ ok: false, error: 'El puente de Studio no está conectado.' });
    const entry = session.results.get(req.params.commandId);
    if (!entry) return res.json({ ok: true, result: null });
    session.results.delete(req.params.commandId);
    return res.json({ ok: true, result: entry.result });
  });

  router.post('/disconnect', rateLimit(20), (req, res) => {
    const session = sessionFor(req);
    if (!session) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    sessionsById.delete(session.id);
    sessionsByClient.delete(session.clientId);
    return res.json({ ok: true, disconnected: true });
  });
  return router;
}

module.exports = { createBridgeRouter, READ_ONLY_TOOLS };
