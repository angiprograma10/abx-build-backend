'use strict';

const crypto = require('crypto');
const { Pool } = require('pg');
const { normalizeLearningFeedback, buildLearningContext } = require('./agents/learning-memory');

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
      CREATE TABLE IF NOT EXISTS mega_learning_feedback (
        id BIGSERIAL PRIMARY KEY,
        owner_hash CHAR(64) NOT NULL,
        rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
        outcome VARCHAR(12) NOT NULL CHECK (outcome IN ('success','partial','failure')),
        category VARCHAR(16) NOT NULL CHECK (category IN ('build','scripting','ui','debugging','other')),
        tags TEXT[] NOT NULL DEFAULT '{}',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS mega_learning_feedback_owner_created
        ON mega_learning_feedback(owner_hash, created_at DESC);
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

async function saveLearningFeedback({ clientId, feedback }) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const normalized = normalizeLearningFeedback(feedback);
  if (!normalized) throw new TypeError('Retroalimentación de aprendizaje inválida.');
  const result = await pool.query(
    'INSERT INTO mega_learning_feedback (owner_hash, rating, outcome, category, tags) VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at AS "createdAt"',
    [owner, normalized.rating, normalized.outcome, normalized.category, normalized.tags]
  );
  return { id: result.rows[0].id, createdAt: result.rows[0].createdAt, ...normalized };
}

async function getLearningContext(clientId) {
  await ensureSchema();
  const owner = ownerHash(clientId);
  const result = await pool.query(
    'SELECT rating, outcome, category, tags FROM mega_learning_feedback WHERE owner_hash = $1 ORDER BY created_at DESC LIMIT 40',
    [owner]
  );
  return buildLearningContext(result.rows);
}

async function closeDatabase() {
  if (pool) await pool.end();
}

module.exports = {
  isConfigured,
  ensureSchema,
  saveConversation,
  listConversations,
  getConversation,
  deleteConversation,
  saveLearningFeedback,
  getLearningContext,
  closeDatabase,
  ownerHash,
  normalizeMessages,
  normalizeDatabaseConnectionString
};
