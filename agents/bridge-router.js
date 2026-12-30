'use strict';

const crypto = require('crypto');
const express = require('express');

const PAIR_TTL_MS = 5 * 60 * 1000;
const SESSION_ACTIVE_MS = 45 * 1000;
const COMMAND_TTL_MS = 5 * 60 * 1000;
const MAX_PENDING_COMMANDS = 10;
const MAX_RESULT_CHARS = 2 * 1024 * 1024;
const READ_ONLY_TOOLS = new Set([
  'list_roblox_studios', 'get_studio_state', 'script_read',
  'script_search', 'script_grep', 'get_console_output', 'screen_capture'
]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest();
}
function hashHex(value) {
  return sha256(value).toString('hex');
}
function constantTimeHex(candidate, expectedHex) {
  if (typeof candidate !== 'string' || typeof expectedHex !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(expectedHex)) return false;
  const actual = sha256(candidate);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
function equalHashHex(candidateHash, expectedHash) {
  if (typeof candidateHash !== 'string' || typeof expectedHash !== 'string' ||
      !/^[0-9a-f]{64}$/i.test(candidateHash) || !/^[0-9a-f]{64}$/i.test(expectedHash)) return false;
  const candidate = Buffer.from(candidateHash, 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}
function validBearer(req) {
  const match = (req.get('authorization') || '').match(/^Bearer ([A-Za-z0-9_-]{40,100})$/);
  return match ? match[1] : '';
}
function validBrowserSecret(req) {
  const value = req.get('x-mega-bridge-secret') || '';
  return /^[0-9a-f]{64}$/i.test(value) ? value : '';
}
function cleanObject(value, maxChars = 12000) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  let encoded;
  try { encoded = JSON.stringify(value); } catch { return null; }
  if (typeof encoded !== 'string' || encoded.length > maxChars) return null;
  try { return JSON.parse(encoded); } catch { return null; }
}
function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createMemoryStore() {
  const pairings = new Map();
  const sessions = new Map();
  const commands = new Map();
  function prune(now = Date.now()) {
    for (const [key, item] of pairings) if (now > item.expiresAt) pairings.delete(key);
    for (const [id, item] of commands) if (now - item.createdAt > COMMAND_TTL_MS) commands.delete(id);
  }
  function isActive(session, now = Date.now()) {
    return Boolean(session && session.ready && now - session.lastSeen <= SESSION_ACTIVE_MS);
  }
  return {
    ready: Promise.resolve(),
    async startPairing({ clientId, codeHash, browserSecretHash, expiresAt }) {
      prune();
      for (const [key, item] of pairings) if (item.clientId === clientId) pairings.delete(key);
      sessions.delete(clientId);
      for (const [id, item] of commands) if (item.clientId === clientId) commands.delete(id);
      pairings.set(codeHash, { clientId, browserSecretHash, expiresAt });
    },
    async claimPairing({ codeHash, bridgeTokenHash }) {
      prune();
      const pairing = pairings.get(codeHash);
      if (!pairing || Date.now() > pairing.expiresAt) {
        pairings.delete(codeHash);
        return null;
      }
      pairings.delete(codeHash);
      const session = {
        id: crypto.randomUUID(), clientId: pairing.clientId,
        browserSecretHash: pairing.browserSecretHash, bridgeTokenHash,
        tools: [], ready: false, lastSeen: Date.now()
      };
      sessions.set(pairing.clientId, session);
      return { id: session.id };
    },
    async getStatus({ clientId, browserSecretHash }) {
      prune();
      const session = sessions.get(clientId);
      if (!session || !equalHashHex(browserSecretHash, session.browserSecretHash)) return null;
      const connected = isActive(session);
      return {
        connected,
        lastSeen: connected ? new Date(session.lastSeen).toISOString() : null,
        tools: connected ? session.tools : []
      };
    },
    async heartbeat({ bridgeTokenHash, tools }) {
      prune();
      const session = [...sessions.values()].find(item => item.bridgeTokenHash === bridgeTokenHash);
      if (!session) return false;
      session.tools = tools;
      session.ready = tools.includes('list_roblox_studios');
      session.lastSeen = Date.now();
      return session.ready;
    },
    async enqueue({ clientId, browserSecretHash, command }) {
      prune();
      const session = sessions.get(clientId);
      if (!session || !constantTimeHex(browserSecretHash, session.browserSecretHash) || !isActive(session)) {
        return { error: 'disconnected' };
      }
      const pending = [...commands.values()].filter(item =>
        item.clientId === clientId && (item.status === 'queued' || item.status === 'running')).length;
      if (pending >= MAX_PENDING_COMMANDS) return { error: 'queue_full' };
      commands.set(command.id, {
        ...command, clientId, status: 'queued', createdAt: Date.now(), result: null
      });
      return { ok: true };
    },
    async takeNext({ bridgeTokenHash }) {
      prune();
      const session = [...sessions.values()].find(item => item.bridgeTokenHash === bridgeTokenHash);
      if (!session) return { error: 'unauthorized' };
      session.lastSeen = Date.now();
      const next = [...commands.values()]
        .filter(item => item.clientId === session.clientId && item.status === 'queued')
        .sort((a, b) => a.createdAt - b.createdAt)[0];
      if (!next) return { command: null };
      next.status = 'running';
      return { command: { id: next.id, tool: next.tool, args: next.args, createdAt: next.createdAt } };
    },
    async storeResult({ bridgeTokenHash, commandId, result }) {
      prune();
      const session = [...sessions.values()].find(item => item.bridgeTokenHash === bridgeTokenHash);
      const command = commands.get(commandId);
      if (!session || !command || command.clientId !== session.clientId || command.status !== 'running') return false;
      command.status = 'completed';
      command.result = result;
      command.completedAt = Date.now();
      session.lastSeen = Date.now();
      return true;
    },
    async readResult({ clientId, browserSecretHash, commandId }) {
      prune();
      const session = sessions.get(clientId);
      if (!session || !constantTimeHex(browserSecretHash, session.browserSecretHash)) return { error: 'unauthorized' };
      const command = commands.get(commandId);
      if (!command || command.clientId !== clientId || command.status !== 'completed') return { result: null };
      commands.delete(commandId);
      return { result: command.result };
    },
    async disconnect({ bridgeTokenHash }) {
      for (const [clientId, session] of sessions) {
        if (session.bridgeTokenHash === bridgeTokenHash) {
          sessions.delete(clientId);
          for (const [id, item] of commands) if (item.clientId === clientId) commands.delete(id);
          return true;
        }
      }
      return false;
    }
  };
}

function createPostgresStore(pool) {
  const schemaStatements = [
    'CREATE TABLE IF NOT EXISTS mega_studio_bridge_pairings (code_hash CHAR(64) PRIMARY KEY, client_hash CHAR(64) NOT NULL, browser_secret_hash CHAR(64) NOT NULL, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())',
    'CREATE INDEX IF NOT EXISTS mega_studio_bridge_pairings_client ON mega_studio_bridge_pairings(client_hash)',
    "CREATE TABLE IF NOT EXISTS mega_studio_bridge_sessions (id UUID PRIMARY KEY, client_hash CHAR(64) NOT NULL UNIQUE, bridge_token_hash CHAR(64) NOT NULL UNIQUE, browser_secret_hash CHAR(64) NOT NULL, tools TEXT[] NOT NULL DEFAULT '{}', ready BOOLEAN NOT NULL DEFAULT FALSE, last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
    "CREATE TABLE IF NOT EXISTS mega_studio_bridge_commands (id UUID PRIMARY KEY, session_id UUID NOT NULL REFERENCES mega_studio_bridge_sessions(id) ON DELETE CASCADE, tool VARCHAR(80) NOT NULL, args JSONB NOT NULL DEFAULT '{}', status VARCHAR(16) NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed')), result JSONB, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), completed_at TIMESTAMPTZ)",
    'CREATE INDEX IF NOT EXISTS mega_studio_bridge_commands_pending ON mega_studio_bridge_commands(session_id, status, created_at)'
  ];
  const ready = schemaStatements.reduce(
    (promise, statement) => promise.then(() => pool.query(statement)),
    Promise.resolve()
  );
  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  return {
    ready,
    async startPairing({ clientHash, codeHash, browserSecretHash, expiresAt }) {
      await ready;
      return transaction(async client => {
        await client.query('DELETE FROM mega_studio_bridge_pairings WHERE expires_at < NOW() OR client_hash = $1', [clientHash]);
        await client.query('DELETE FROM mega_studio_bridge_sessions WHERE client_hash = $1', [clientHash]);
        await client.query(
          'INSERT INTO mega_studio_bridge_pairings (code_hash, client_hash, browser_secret_hash, expires_at) VALUES ($1, $2, $3, $4)',
          [codeHash, clientHash, browserSecretHash, new Date(expiresAt)]
        );
      });
    },
    async claimPairing({ codeHash, bridgeTokenHash }) {
      await ready;
      return transaction(async client => {
        const selected = await client.query(
          'SELECT client_hash, browser_secret_hash FROM mega_studio_bridge_pairings WHERE code_hash = $1 AND expires_at > NOW() FOR UPDATE',
          [codeHash]
        );
        if (!selected.rowCount) {
          await client.query('DELETE FROM mega_studio_bridge_pairings WHERE code_hash = $1', [codeHash]);
          return null;
        }
        const pairing = selected.rows[0];
        const id = crypto.randomUUID();
        await client.query('DELETE FROM mega_studio_bridge_sessions WHERE client_hash = $1', [pairing.client_hash]);
        await client.query(
          'INSERT INTO mega_studio_bridge_sessions (id, client_hash, bridge_token_hash, browser_secret_hash) VALUES ($1, $2, $3, $4)',
          [id, pairing.client_hash, bridgeTokenHash, pairing.browser_secret_hash]
        );
        await client.query('DELETE FROM mega_studio_bridge_pairings WHERE code_hash = $1', [codeHash]);
        return { id };
      });
    },
    async getStatus({ clientHash, browserSecretHash }) {
      await ready;
      const result = await pool.query(
        "SELECT ready AND last_seen > NOW() - INTERVAL '45 seconds' AS connected, CASE WHEN ready AND last_seen > NOW() - INTERVAL '45 seconds' THEN last_seen ELSE NULL END AS last_seen, CASE WHEN ready AND last_seen > NOW() - INTERVAL '45 seconds' THEN tools ELSE '{}'::text[] END AS tools FROM mega_studio_bridge_sessions WHERE client_hash = $1 AND browser_secret_hash = $2",
        [clientHash, browserSecretHash]
      );
      if (!result.rowCount) return null;
      return {
        connected: result.rows[0].connected,
        lastSeen: result.rows[0].last_seen ? new Date(result.rows[0].last_seen).toISOString() : null,
        tools: result.rows[0].tools || []
      };
    },
    async heartbeat({ bridgeTokenHash, tools }) {
      await ready;
      const result = await pool.query(
        "UPDATE mega_studio_bridge_sessions SET tools = $2, ready = ('list_roblox_studios' = ANY($2)), last_seen = NOW() WHERE bridge_token_hash = $1 RETURNING ready",
        [bridgeTokenHash, tools]
      );
      return Boolean(result.rows[0]?.ready);
    },
    async enqueue({ clientHash, browserSecretHash, command }) {
      await ready;
      return transaction(async client => {
        const selected = await client.query(
          "SELECT id FROM mega_studio_bridge_sessions WHERE client_hash = $1 AND browser_secret_hash = $2 AND ready = TRUE AND last_seen > NOW() - INTERVAL '45 seconds' FOR UPDATE",
          [clientHash, browserSecretHash]
        );
        if (!selected.rowCount) return { error: 'disconnected' };
        const sessionId = selected.rows[0].id;
        await client.query(
          "DELETE FROM mega_studio_bridge_commands WHERE session_id = $1 AND created_at < NOW() - INTERVAL '5 minutes'",
          [sessionId]
        );
        const count = await client.query(
          "SELECT COUNT(*)::int AS count FROM mega_studio_bridge_commands WHERE session_id = $1 AND status IN ('queued','running')",
          [sessionId]
        );
        if (count.rows[0].count >= MAX_PENDING_COMMANDS) return { error: 'queue_full' };
        await client.query(
          'INSERT INTO mega_studio_bridge_commands (id, session_id, tool, args) VALUES ($1, $2, $3, $4)',
          [command.id, sessionId, command.tool, command.args]
        );
        return { ok: true };
      });
    },
    async takeNext({ bridgeTokenHash }) {
      await ready;
      return transaction(async client => {
        const session = await client.query(
          'UPDATE mega_studio_bridge_sessions SET last_seen = NOW() WHERE bridge_token_hash = $1 RETURNING id',
          [bridgeTokenHash]
        );
        if (!session.rowCount) return { error: 'unauthorized' };
        const pending = await client.query(
          "SELECT id, tool, args, created_at FROM mega_studio_bridge_commands WHERE session_id = $1 AND status = 'queued' ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED",
          [session.rows[0].id]
        );
        if (!pending.rowCount) return { command: null };
        const command = pending.rows[0];
        await client.query("UPDATE mega_studio_bridge_commands SET status = 'running' WHERE id = $1", [command.id]);
        return {
          command: {
            id: command.id, tool: command.tool, args: command.args,
            createdAt: new Date(command.created_at).getTime()
          }
        };
      });
    },
    async storeResult({ bridgeTokenHash, commandId, result }) {
      await ready;
      const stored = await pool.query(
        "UPDATE mega_studio_bridge_commands AS command SET status = 'completed', result = $3, completed_at = NOW() FROM mega_studio_bridge_sessions AS session WHERE session.bridge_token_hash = $1 AND command.session_id = session.id AND command.id = $2 AND command.status = 'running' RETURNING command.id",
        [bridgeTokenHash, commandId, result]
      );
      if (stored.rowCount) {
        await pool.query('UPDATE mega_studio_bridge_sessions SET last_seen = NOW() WHERE bridge_token_hash = $1', [bridgeTokenHash]);
      }
      return stored.rowCount > 0;
    },
    async readResult({ clientHash, browserSecretHash, commandId }) {
      await ready;
      return transaction(async client => {
        const selected = await client.query(
          "SELECT command.id, command.result FROM mega_studio_bridge_commands AS command JOIN mega_studio_bridge_sessions AS session ON session.id = command.session_id WHERE session.client_hash = $1 AND session.browser_secret_hash = $2 AND command.id = $3 AND command.status = 'completed' FOR UPDATE",
          [clientHash, browserSecretHash, commandId]
        );
        if (!selected.rowCount) {
          const exists = await client.query(
            'SELECT 1 FROM mega_studio_bridge_sessions WHERE client_hash = $1 AND browser_secret_hash = $2',
            [clientHash, browserSecretHash]
          );
          return exists.rowCount ? { result: null } : { error: 'unauthorized' };
        }
        await client.query('DELETE FROM mega_studio_bridge_commands WHERE id = $1', [commandId]);
        return { result: selected.rows[0].result };
      });
    },
    async disconnect({ bridgeTokenHash }) {
      await ready;
      const result = await pool.query(
        'DELETE FROM mega_studio_bridge_sessions WHERE bridge_token_hash = $1 RETURNING id',
        [bridgeTokenHash]
      );
      return result.rowCount > 0;
    }
  };
}

function createBridgeRouter({ rateLimit, validClientId, pool = null }) {
  const router = express.Router();
  const store = pool ? createPostgresStore(pool) : createMemoryStore();

  router.post('/pair/start', rateLimit(10), asyncRoute(async (req, res) => {
    const clientId = validClientId(req.body?.clientId);
    const browserSecret = typeof req.body?.clientSecret === 'string' ? req.body.clientSecret : '';
    if (!clientId || !/^[0-9a-f]{64}$/i.test(browserSecret)) {
      return res.status(400).json({ ok: false, error: 'Perfil o credencial del navegador inválidos.' });
    }
    const code = crypto.randomBytes(8).toString('base64url').slice(0, 10);
    await store.startPairing({
      clientId, clientHash: hashHex(clientId), codeHash: hashHex(code),
      browserSecretHash: hashHex(browserSecret), expiresAt: Date.now() + PAIR_TTL_MS
    });
    return res.json({ ok: true, pairingCode: code, expiresInSeconds: 300 });
  }));

  router.post('/pair/claim', rateLimit(10), asyncRoute(async (req, res) => {
    const code = typeof req.body?.pairingCode === 'string' ? req.body.pairingCode.trim() : '';
    if (!/^[A-Za-z0-9_-]{10}$/.test(code)) {
      return res.status(400).json({ ok: false, error: 'Código de vinculación inválido.' });
    }
    const bridgeToken = crypto.randomBytes(32).toString('base64url');
    const claimed = await store.claimPairing({
      codeHash: hashHex(code), bridgeTokenHash: hashHex(bridgeToken)
    });
    if (!claimed) return res.status(404).json({ ok: false, error: 'El código expiró o ya fue utilizado.' });
    return res.json({ ok: true, bridgeToken, connected: false });
  }));

  router.get('/status', rateLimit(60), asyncRoute(async (req, res) => {
    const clientId = validClientId(req.query?.clientId);
    const browserSecret = validBrowserSecret(req);
    if (!clientId || !browserSecret) {
      return res.status(401).json({ ok: false, error: 'El navegador no está autorizado para consultar este puente.' });
    }
    const status = await store.getStatus({
      clientId, clientHash: hashHex(clientId), browserSecretHash: hashHex(browserSecret)
    });
    if (!status) return res.json({ ok: true, connected: false, lastSeen: null, tools: [] });
    return res.json({ ok: true, ...status });
  }));

  router.post('/heartbeat', rateLimit(120), asyncRoute(async (req, res) => {
    const token = validBearer(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    const tools = Array.isArray(req.body?.tools)
      ? [...new Set(req.body.tools.filter(name => typeof name === 'string' && READ_ONLY_TOOLS.has(name)))]
      : [];
    if (!tools.includes('list_roblox_studios')) {
      return res.status(409).json({ ok: false, error: 'Roblox Studio no publicó las herramientas mínimas de lectura.' });
    }
    const ready = await store.heartbeat({ bridgeTokenHash: hashHex(token), tools });
    if (!ready) return res.status(401).json({ ok: false, error: 'La sesión del puente ya no existe. Vuelve a vincular Studio.' });
    return res.json({ ok: true, connected: true, acceptedTools: tools.length });
  }));

  router.post('/command', rateLimit(60), asyncRoute(async (req, res) => {
    const clientId = validClientId(req.body?.clientId);
    const browserSecret = validBrowserSecret(req);
    const tool = typeof req.body?.tool === 'string' ? req.body.tool : '';
    const args = cleanObject(req.body?.args || {}, 12000);
    if (!clientId || !browserSecret) {
      return res.status(401).json({ ok: false, error: 'El navegador no está autorizado para usar este puente.' });
    }
    if (!READ_ONLY_TOOLS.has(tool) || !args) {
      return res.status(400).json({ ok: false, error: 'Solicitud de herramienta no válida o no permitida.' });
    }
    if (tool !== 'list_roblox_studios' &&
        (typeof args.studio_id !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(args.studio_id))) {
      return res.status(400).json({ ok: false, error: 'Selecciona una instancia de Studio válida.' });
    }
    const clientHash = hashHex(clientId);
    const browserSecretHash = hashHex(browserSecret);
    const status = await store.getStatus({ clientId, clientHash, browserSecretHash });
    if (!status || !status.connected) {
      return res.status(409).json({ ok: false, error: 'El puente de Studio no está conectado o necesita volver a vincularse.' });
    }
    if (!status.tools.includes(tool)) {
      return res.status(409).json({ ok: false, error: 'Esta versión de Roblox Studio no ofrece esa herramienta MCP.' });
    }
    const commandId = crypto.randomUUID();
    const queued = await store.enqueue({
      clientId, clientHash, browserSecretHash,
      command: { id: commandId, tool, args }
    });
    if (queued.error === 'queue_full') return res.status(429).json({ ok: false, error: 'Hay demasiadas consultas pendientes.' });
    if (!queued.ok) return res.status(409).json({ ok: false, error: 'El puente de Studio dejó de estar conectado.' });
    return res.json({ ok: true, queued: true, commandId });
  }));

  router.get('/next', rateLimit(120), asyncRoute(async (req, res) => {
    const token = validBearer(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    const result = await store.takeNext({ bridgeTokenHash: hashHex(token) });
    if (result.error) return res.status(401).json({ ok: false, error: 'La sesión del puente expiró. Vuelve a vincular Studio.' });
    return res.json({ ok: true, command: result.command || null });
  }));

  router.post('/result', rateLimit(120), asyncRoute(async (req, res) => {
    const token = validBearer(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    const commandId = typeof req.body?.commandId === 'string' ? req.body.commandId : '';
    const result = cleanObject(req.body?.result, MAX_RESULT_CHARS);
    if (!UUID_RE.test(commandId) || !result) {
      return res.status(400).json({ ok: false, error: 'Resultado de herramienta inválido.' });
    }
    const stored = await store.storeResult({ bridgeTokenHash: hashHex(token), commandId, result });
    if (!stored) return res.status(409).json({ ok: false, error: 'La consulta ya expiró o no pertenece a este puente.' });
    return res.json({ ok: true, stored: true });
  }));

  router.get('/result/:commandId', rateLimit(90), asyncRoute(async (req, res) => {
    const clientId = validClientId(req.query?.clientId);
    const browserSecret = validBrowserSecret(req);
    const commandId = req.params.commandId || '';
    if (!clientId || !browserSecret || !UUID_RE.test(commandId)) {
      return res.status(401).json({ ok: false, error: 'Solicitud del navegador no autorizada.' });
    }
    const result = await store.readResult({
      clientId, clientHash: hashHex(clientId),
      browserSecretHash: hashHex(browserSecret), commandId
    });
    if (result.error) return res.status(401).json({ ok: false, error: 'El navegador no está autorizado para este puente.' });
    return res.json({ ok: true, result: result.result ?? null, pending: result.result == null });
  }));

  router.post('/disconnect', rateLimit(20), asyncRoute(async (req, res) => {
    const token = validBearer(req);
    if (!token) return res.status(401).json({ ok: false, error: 'Puente no autorizado.' });
    const disconnected = await store.disconnect({ bridgeTokenHash: hashHex(token) });
    if (!disconnected) return res.status(401).json({ ok: false, error: 'La sesión del puente ya había terminado.' });
    return res.json({ ok: true, disconnected: true });
  }));

  return router;
}

module.exports = { createBridgeRouter, READ_ONLY_TOOLS, createMemoryStore, createPostgresStore };
