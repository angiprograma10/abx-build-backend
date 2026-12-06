'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getRotatedHalfExtents, inspectPartGeometry } = require('../quality-engine');

test('rotated dimensions contribute to the correct world-axis bounds', () => {
  const half = getRotatedHalfExtents([10, 2, 1], [0, 90, 0]);
  assert.ok(Math.abs(half[0] - 0.5) < 1e-9);
  assert.ok(Math.abs(half[1] - 1) < 1e-9);
  assert.ok(Math.abs(half[2] - 5) < 1e-9);
});

test('geometry inspection reports duplicate names and duplicate placements', () => {
  const parts = [
    { name: 'Wall', shape: 'Block', position: [0, 0, 0], size: [4, 4, 1] },
    { name: 'wall', shape: 'Block', position: [0, 0, 0], size: [4, 4, 1] }
  ];
  const report = inspectPartGeometry(parts);
  assert.equal(report.metrics.duplicateNames, 1);
  assert.equal(report.metrics.duplicateGeometry, 1);
  assert.ok(report.issues.some(issue => issue.includes('nombres')));
});

test('geometry inspection catches extreme and microscopic dimensions', () => {
  const report = inspectPartGeometry([
    { name: 'Huge', position: [100001, 0, 0], size: [2049, 1, 1] },
    { name: 'Tiny', position: [0, 0, 0], size: [0.01, 1, 1] }
  ]);
  assert.equal(report.metrics.outOfBoundsParts, 1);
  assert.equal(report.metrics.oversizedParts, 1);
  assert.equal(report.metrics.microscopicParts, 1);
});

test('oriented bounds include the full rotated part, not only its center', () => {
  const report = inspectPartGeometry([
    { name: 'LongBeam', position: [0, 0, 0], size: [10, 2, 1], rotation: [0, 90, 0] }
  ]);
  assert.deepEqual(report.metrics.orientedBounds.span, [1, 2, 10]);
});


test('geometry inspection blocks missing, malformed and non-positive dimensions', () => {
  const report = inspectPartGeometry([
    { name: 'MissingPosition', size: [2, 2, 2] },
    { name: 'BadSize', position: [0, 0, 0], size: [2, 0, 2] },
    { name: 'BadRotation', position: [0, 0, 0], size: [2, 2, 2], rotation: [0, 'bad', 0] }
  ]);
  assert.equal(report.metrics.invalidPositionParts, 1);
  assert.equal(report.metrics.invalidSizeParts, 1);
  assert.equal(report.metrics.invalidRotationParts, 1);
  assert.ok(report.issues.some(issue => issue.includes('posiciones XYZ')));
  assert.ok(report.issues.some(issue => issue.includes('tamaños XYZ')));
  assert.ok(report.issues.some(issue => issue.includes('rotaciones XYZ')));
});

test('geometry inspection accepts valid models without introducing false blocking issues', () => {
  const report = inspectPartGeometry([
    { name: 'Base', position: [0, 1, 0], size: [12, 2, 12], rotation: [0, 0, 0] },
    { name: 'Wall', position: [0, 4, -5], size: [12, 4, 1], rotation: [0, 0, 0] }
  ]);
  assert.deepEqual(report.issues, []);
});
