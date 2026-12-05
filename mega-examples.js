'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DATASETS = Object.freeze({
  'mega-build': [
    'training/exports/mega-build-gemini.jsonl',
    'training/exports/mega-build-v2-gemini.jsonl'
  ],
  'mega-ui': ['training/exports/mega-ui-gemini.jsonl']
});

const STOP_WORDS = new Set([
  'para','como','con','una','uno','unos','unas','que','por','del','las','los','de','la','el',
  'al','en','y','o','un','es','sea','sus','sobre','desde','este','esta','esto','hacer','haz',
  'crea','crear','quiero','necesito','disena','construye','construir','sistema','juego'
]);
const cache = new Map();

function tokens(value) {
  return String(value || '').toLocaleLowerCase('es')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .match(/[a-z0-9_]{3,}/g) || [];
}

function readDataset(relativePath) {
  try {
    const content = fs.readFileSync(path.join(__dirname, relativePath), 'utf8');
    return content.split(/\r?\n/).filter(Boolean).map((line, index) => {
      try {
        const row = JSON.parse(line);
        const userText = row.contents?.find(item => item.role === 'user')?.parts
          ?.map(part => part.text || '').join('\n') || '';
        const modelText = row.contents?.find(item => item.role === 'model')?.parts
          ?.map(part => part.text || '').join('\n') || '';
        if (!userText || !modelText) return null;
        let output;
        try { output = JSON.parse(modelText); } catch { return null; }
        return {
          id: relativePath + ':' + index,
          request: userText.slice(-1800),
          output,
          words: new Set(tokens(userText))
        };
      } catch { return null; }
    }).filter(Boolean);
  } catch { return []; }
}

function datasetFor(roleId) {
  if (!cache.has(roleId)) {
    cache.set(roleId, (DATASETS[roleId] || []).flatMap(readDataset));
  }
  return cache.get(roleId);
}

function scoreExample(example, queryTokens) {
  if (!queryTokens.size || !example.words.size) return 0;
  let score = 0;
  for (const token of queryTokens) {
    if (example.words.has(token)) score += token.length >= 7 ? 2 : 1;
  }
  return score / Math.sqrt(example.words.size);
}

function summarizeAction(action) {
  if (!action || typeof action !== 'object') return '';
  if (action.type === 'CREATE_MODEL_BLUEPRINT') {
    const objects = Array.isArray(action.objects) ? action.objects : [];
    const samples = objects.slice(0, 7).map(item =>
      [item.name, item.shape, item.material, item.color].filter(Boolean).join(' / ')
    );
    return '- CREATE_MODEL_BLUEPRINT: ' + (action.name || 'modelo') + '; ' +
      objects.length + ' piezas. Muestras: ' + samples.join('; ');
  }
  if (action.type === 'CREATE_TREE') {
    const nodes = [];
    const visit = (node, depth) => {
      if (!node || nodes.length >= 14) return;
      nodes.push('  '.repeat(depth) + (node.className || 'Instance') + ': ' + (node.name || 'sin nombre'));
      for (const child of (Array.isArray(node.children) ? node.children : [])) visit(child, depth + 1);
    };
    visit(action.root, 0);
    return '- CREATE_TREE bajo ' + (action.parent || 'Workspace') + ':\n' + nodes.join('\n');
  }
  return '- ' + (action.type || 'acción') + ': ' + (action.name || '');
}

function formatExample(example) {
  const reply = typeof example.output.reply === 'string' ? example.output.reply.slice(0, 320) : '';
  const actions = Array.isArray(example.output.actions) ? example.output.actions : [];
  return [
    'SOLICITUD DE REFERENCIA: ' + example.request.slice(-900),
    reply ? 'RESULTADO: ' + reply : '',
    'ESTRUCTURA DE REFERENCIA:',
    ...actions.slice(0, 2).map(summarizeAction)
  ].filter(Boolean).join('\n');
}

function getRelevantExamples(roleId, message, limit = 2) {
  if (!DATASETS[roleId]) return '';
  const queryTokens = new Set(tokens(message).filter(token => !STOP_WORDS.has(token)));
  const ranked = datasetFor(roleId)
    .map(example => ({ example, score: scoreExample(example, queryTokens) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || a.example.id.localeCompare(b.example.id))
    .slice(0, Math.max(1, Math.min(3, Number(limit) || 2)));
  if (!ranked.length) return '';
  const sections = ranked.map((item, index) =>
    'EJEMPLO ' + (index + 1) + '\n' + formatExample(item.example)
  );
  let result = 'REFERENCIAS INTERNAS DEL DATASET MEGA (orientativas; no copiar literalmente):\n' +
    sections.join('\n\n');
  return result.length > 5200 ? result.slice(0, 5200) : result;
}

module.exports = { getRelevantExamples };
