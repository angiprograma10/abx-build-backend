'use strict';

const crypto = require('crypto');
const { Pool } = require('pg');

function normalizeDatabaseConnectionString(connectionString) {
  if (typeof connectionString !== 'string' || !connectionString.trim()) return '';
  // pg-connection-string currently aliases these legacy modes to verify-full,
  // and warns that a future major will change their meaning. Make today's
  // effective behavior explicit instead of accepting a future downgrade.
  return connectionString.replace(
    /([?&]sslmode=)(?:prefer|require|verify-ca)(?=(&|$))/gi,
    '$1verify-full'
  );
}

const databaseConnectionString = normalizeDatabaseConnectionString(process.env.DATABASE_URL || '');
const databaseUsesVerifiedExternalTls = /[?&]sslmode=verify-full(?:&|$)/i.test(databaseConnectionString);
const pool = databaseConnectionString
  ? new Pool({
      connectionString: databaseConnectionString,
      // Render external Postgres URLs include sslmode; Render certificates are
      // trusted by standard Node CA stores. Internal URLs have no sslmode and
      // preserve the existing private-network TLS behavior.
      ssl: process.env.DATABASE_SSL === 'disable'
        ? false
        : { rejectUnauthorized: databaseUsesVerifiedExternalTls },
      max: Number(process.env.DB_POOL_MAX || 5),
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 8000
    })
  : null;

let schemaPromise = null;

function ownerHash(clientId) {
  if (typeof clientId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(clientId)) {
    throw new TypeError('Identificador de cliente inválido.');
  }
  return crypto.createHash('sha256').update(clientId).digest('hex');
}

function isConfigured() {
  return Boolean(pool);
}

function getPool() {
  return pool;
}

async function ensureSchema() {
  if (!pool) throw new Error('DATABASE_URL no está configurada.');
  if (!schemaPromise) {
    schemaPromise = pool.query(`
      CREATE TABLE IF NOT EXISTS mega_conversations (
        id UUID PRIMARY KEY,
        owner_hash CHAR(64) NOT NULL,
        title VARCHAR(120) NOT NULL DEFAULT 'Nuevo trabajo',
        model VARCHAR(80) NOT NULL DEFAULT 'mega-lite',
        message_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS mega_conversations_owner_updated
        ON mega_conversations(owner_hash, updated_at DESC);
      CREATE TABLE IF NOT EXISTS mega_messages (
        id BIGSERIAL PRIMARY KEY,
        conversation_id UUID NOT NULL REFERENCES mega_conversations(id) ON DELETE CASCADE,
        role VARCHAR(16) NOT NULL CHECK (role IN ('user','assistant')),
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS mega_messages_conversation_order
        ON mega_messages(conversation_id, id ASC);
      CREATE TABLE IF NOT EXISTS mega_studio_feedback (
        id BIGSERIAL PRIMARY KEY,
        owner_hash CHAR(64) NOT NULL,
        status VARCHAR(16) NOT NULL CHECK (status IN ('applied','failed','rejected')),
        action_type VARCHAR(80) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS mega_studio_feedback_owner_recent
        ON mega_studio_feedback(owner_hash, created_at DESC);
    `).catch(error => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages)) throw new TypeError('El historial debe ser una lista.');
  return messages.slice(-50).map(item => {
    const role = item?.role === 'model' ? 'assistant' : item?.role;
    if (!['user', 'assistant'].includes(role)) throw new TypeError('Rol de mensaje inválido.');
    if (typeof item?.content !== 'string' || !item.content.trim()) throw new TypeError('Mensaje vacío o inválido.');
    return { role, content: item.content.trim().slice(0, 4000) };
  });
}

async function saveConversation({ clientId, conversationId, title, model, messages }) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const rows = normalizeMessages(messages);
  const id = conversationId;
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new TypeError('Identificador de trabajo inválido.');
  }
  const cleanTitle = String(title || rows.find(row => row.role === 'user')?.content || 'Nuevo trabajo')
    .replace(/\s+/g, ' ').trim().slice(0, 120) || 'Nuevo trabajo';
  const cleanModel = String(model || 'mega-lite').slice(0, 80);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const upsert = await client.query(`
      INSERT INTO mega_conversations (id, owner_hash, title, model, message_count)
      VALUES ($1, $2, $3, $4, 0)
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        model = EXCLUDED.model,
        updated_at = NOW()
      WHERE mega_conversations.owner_hash = EXCLUDED.owner_hash
      RETURNING id
    `, [id, owner, cleanTitle, cleanModel]);
    if (!upsert.rowCount) throw new Error('No se encontró el trabajo o no pertenece a este perfil.');
    await client.query('DELETE FROM mega_messages WHERE conversation_id = $1', [id]);
    for (const row of rows) {
      await client.query(
        'INSERT INTO mega_messages (conversation_id, role, content) VALUES ($1, $2, $3)',
        [id, row.role, row.content]
      );
    }
    await client.query(
      'UPDATE mega_conversations SET message_count = $2, updated_at = NOW() WHERE id = $1',
      [id, rows.length]
    );
    await client.query('COMMIT');
    return { id, title: cleanTitle, model: cleanModel, messageCount: rows.length };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function listConversations(clientId) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const result = await pool.query(`
    SELECT id, title, model, message_count AS "messageCount",
           created_at AS "createdAt", updated_at AS "updatedAt"
    FROM mega_conversations
    WHERE owner_hash = $1
    ORDER BY updated_at DESC
    LIMIT 60
  `, [owner]);
  return result.rows;
}

async function getConversation(clientId, id) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const conversation = await pool.query(`
    SELECT id, title, model, message_count AS "messageCount",
           created_at AS "createdAt", updated_at AS "updatedAt"
    FROM mega_conversations WHERE id = $1 AND owner_hash = $2
  `, [id, owner]);
  if (!conversation.rowCount) return null;
  const messages = await pool.query(`
    SELECT role, content, created_at AS "createdAt"
    FROM mega_messages WHERE conversation_id = $1 ORDER BY id ASC
  `, [id]);
  return { ...conversation.rows[0], messages: messages.rows };
}

async function deleteConversation(clientId, id) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const result = await pool.query(
    'DELETE FROM mega_conversations WHERE id = $1 AND owner_hash = $2',
    [id, owner]
  );
  return result.rowCount > 0;
}


function normalizeStudioFeedback(input) {
  const status = typeof input?.status === 'string' ? input.status.trim().toLowerCase() : '';
  const actionType = typeof input?.actionType === 'string' ? input.actionType.trim().toUpperCase() : '';
  if (!['applied', 'failed', 'rejected'].includes(status)) {
    throw new TypeError('Estado de resultado de Studio inválido.');
  }
  if (!/^[A-Z][A-Z0-9_]{1,79}$/.test(actionType)) {
    throw new TypeError('Tipo de acción de Studio inválido.');
  }
  return { status, actionType };
}

async function saveStudioFeedback({ clientId, status, actionType }) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const feedback = normalizeStudioFeedback({ status, actionType });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO mega_studio_feedback (owner_hash, status, action_type) VALUES ($1, $2, $3)',
      [owner, feedback.status, feedback.actionType]
    );
    // Keep only the 500 newest feedback signals per profile.
    await client.query(
      'DELETE FROM mega_studio_feedback WHERE owner_hash = $1 AND id NOT IN (SELECT id FROM mega_studio_feedback WHERE owner_hash = $1 ORDER BY id DESC LIMIT 500)',
      [owner]
    );
    await client.query('COMMIT');
    return { stored: true };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function listStudioFeedback(clientId, limit = 20) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const safeLimit = Number.isInteger(limit) ? Math.max(1, Math.min(40, limit)) : 20;
  const result = await pool.query(
    'SELECT action_type AS "actionType", COUNT(*)::int AS total, ' +
    "COUNT(*) FILTER (WHERE status = 'applied')::int AS applied, " +
    "COUNT(*) FILTER (WHERE status = 'failed')::int AS failed, " +
    "COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected, " +
    'MAX(created_at) AS "lastSeen" FROM mega_studio_feedback ' +
    'WHERE owner_hash = $1 GROUP BY action_type ORDER BY MAX(created_at) DESC LIMIT $2',
    [owner, safeLimit]
  );
  return result.rows;
}

async function closeDatabase() {
  if (pool) await pool.end();
}

module.exports = {
  isConfigured,
  getPool,
  ensureSchema,
  saveConversation,
  listConversations,
  getConversation,
  deleteConversation,
  saveStudioFeedback,
  listStudioFeedback,
  normalizeStudioFeedback,
  closeDatabase,
  ownerHash,
  normalizeMessages,
  normalizeDatabaseConnectionString
};
