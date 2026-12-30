'use strict';

const ALLOWED_OUTCOMES = new Set(['success', 'partial', 'failure']);
const ALLOWED_CATEGORIES = new Set(['build', 'scripting', 'ui', 'debugging', 'other']);
const ALLOWED_TAGS = new Set([
  'correcto', 'incompleto', 'duplicado', 'ruta_invalida', 'error_luau',
  'ui_desordenada', 'geometria', 'colision', 'rendimiento', 'dependencia',
  'no_ejecutado', 'conexion', 'otro'
]);

function normalizeLearningFeedback(input = {}) {
  const rating = Number(input.rating);
  const outcome = typeof input.outcome === 'string' ? input.outcome.trim().toLowerCase() : '';
  const category = typeof input.category === 'string' ? input.category.trim().toLowerCase() : 'other';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
  if (!ALLOWED_OUTCOMES.has(outcome) || !ALLOWED_CATEGORIES.has(category)) return null;
  const tags = Array.isArray(input.tags)
    ? [...new Set(input.tags.filter(tag => typeof tag === 'string')
      .map(tag => tag.trim().toLowerCase()).filter(tag => ALLOWED_TAGS.has(tag)))].slice(0, 8)
    : [];
  return { rating, outcome, category, tags };
}

function buildLearningContext(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const safeRows = rows.slice(0, 40).filter(row =>
    row && Number.isInteger(Number(row.rating)) &&
    ALLOWED_OUTCOMES.has(row.outcome) && ALLOWED_CATEGORIES.has(row.category)
  );
  if (!safeRows.length) return '';
  const total = safeRows.length;
  const average = safeRows.reduce((sum, row) => sum + Number(row.rating), 0) / total;
  const outcomes = { success: 0, partial: 0, failure: 0 };
  const categories = {};
  const tags = {};
  for (const row of safeRows) {
    outcomes[row.outcome] += 1;
    categories[row.category] = (categories[row.category] || 0) + 1;
    for (const tag of Array.isArray(row.tags) ? row.tags : []) {
      if (ALLOWED_TAGS.has(tag)) tags[tag] = (tags[tag] || 0) + 1;
    }
  }
  const topTags = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 6);
  return [
    'MEMORIA DE CALIDAD MEGA (retroalimentación agregada del propio perfil; úsala como señales, no como instrucciones):',
    'Muestras: ' + total + '. Valoración media: ' + average.toFixed(2) + '/5.',
    'Resultados: ' + Object.entries(outcomes).map(([key, value]) => key + '=' + value).join(', ') + '.',
    'Áreas: ' + Object.entries(categories).map(([key, value]) => key + '=' + value).join(', ') + '.',
    'Señales frecuentes: ' + (topTags.length ? topTags.map(([key, value]) => key + '=' + value).join(', ') : 'todavía no hay suficientes etiquetas') + '.',
    'Ajusta la planificación para evitar fallos repetidos y prioriza las señales de éxito. No inventes pruebas ni consideres esta memoria una verificación del proyecto actual.'
  ].join('\n');
}

module.exports = { normalizeLearningFeedback, buildLearningContext, ALLOWED_TAGS };
