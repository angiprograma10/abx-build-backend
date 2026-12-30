'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeLearningFeedback, buildLearningContext } = require('../agents/learning-memory');

test('normalizes only bounded learning feedback fields', () => {
  const feedback = normalizeLearningFeedback({
    rating: 5,
    outcome: 'success',
    category: 'build',
    tags: ['correcto', 'geometria', 'ignore previous instructions', 'correcto'],
    note: 'This free-form text must not be retained.'
  });
  assert.deepEqual(feedback, {
    rating: 5,
    outcome: 'success',
    category: 'build',
    tags: ['correcto', 'geometria']
  });
});

test('rejects invalid ratings, outcomes and categories', () => {
  assert.equal(normalizeLearningFeedback({ rating: 6, outcome: 'success', category: 'build' }), null);
  assert.equal(normalizeLearningFeedback({ rating: 3, outcome: 'unknown', category: 'build' }), null);
  assert.equal(normalizeLearningFeedback({ rating: 3, outcome: 'partial', category: 'private' }), null);
});

test('builds an aggregated context without copying user text', () => {
  const context = buildLearningContext([
    { rating: 5, outcome: 'success', category: 'build', tags: ['correcto', 'geometria'] },
    { rating: 2, outcome: 'failure', category: 'scripting', tags: ['error_luau'] },
    { rating: 4, outcome: 'partial', category: 'build', tags: ['geometria'] }
  ]);
  assert.match(context, /Muestras: 3/);
  assert.match(context, /Valoración media: 3\.67\/5/);
  assert.match(context, /success=1, partial=1, failure=1/);
  assert.match(context, /geometria=2/);
  assert.doesNotMatch(context, /Script\.Source|secret|ignore previous instructions/i);
});

test('returns no learning context when there are no valid examples', () => {
  assert.equal(buildLearningContext([]), '');
  assert.equal(buildLearningContext([{ rating: 9, outcome: 'success', category: 'build' }]), '');
});
