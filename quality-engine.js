'use strict';

// Deterministic geometry checks shared by MEGA's build-quality gate.
// Roblox rotations are expressed in degrees; extents are calculated from
// the absolute rotation matrix so rotated parts contribute correctly to bounds.
function finiteVector3(value) {
  return Array.isArray(value) && value.length >= 3 &&
    value.slice(0, 3).every(component =>
      component !== null && component !== undefined && component !== '' &&
      Number.isFinite(Number(component))
    );
}

function rotationMatrix(rotation = [0, 0, 0]) {
  const [x, y, z] = rotation.slice(0, 3).map(value => Number(value || 0) * Math.PI / 180);
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  const cz = Math.cos(z), sz = Math.sin(z);

  // Rz * Ry * Rx (Euler XYZ composition).
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx]
  ];
}

function getRotatedHalfExtents(size, rotation = [0, 0, 0]) {
  if (!finiteVector3(size)) return [0, 0, 0];
  const matrix = rotationMatrix(finiteVector3(rotation) ? rotation : [0, 0, 0]);
  const half = size.slice(0, 3).map(value => Math.abs(Number(value)) / 2);
  return matrix.map(row =>
    row.reduce((sum, coefficient, index) => sum + Math.abs(coefficient) * half[index], 0)
  );
}

function rounded(value) {
  return Math.round(Number(value) * 100) / 100;
}

function inspectPartGeometry(parts) {
  const source = Array.isArray(parts) ? parts : [];
  const names = source.map(part => String(part && part.name || '').trim().toLowerCase()).filter(Boolean);
  const duplicateNames = names.length - new Set(names).size;
  let invalidPositionParts = 0;
  let invalidSizeParts = 0;
  let invalidRotationParts = 0;
  let outOfBoundsParts = 0;
  let oversizedParts = 0;
  let microscopicParts = 0;
  const signatures = [];

  const bounds = {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity]
  };

  for (const part of source) {
    if (!part || !finiteVector3(part.position)) {
      invalidPositionParts++;
      continue;
    }
    if (!finiteVector3(part.size) || part.size.slice(0, 3).some(value => Number(value) <= 0)) {
      invalidSizeParts++;
      continue;
    }
    if (part.rotation !== undefined && part.rotation !== null && !finiteVector3(part.rotation)) {
      invalidRotationParts++;
      continue;
    }

    const position = part.position.slice(0, 3).map(Number);
    const size = part.size.slice(0, 3).map(Number);
    const rotation = finiteVector3(part.rotation) ? part.rotation.slice(0, 3).map(Number) : [0, 0, 0];
    if (position.some(value => Math.abs(value) > 100000)) outOfBoundsParts++;
    if (size.some(value => value > 2048)) oversizedParts++;
    if (size.some(value => value < 0.05)) microscopicParts++;

    const half = getRotatedHalfExtents(size, rotation);
    for (let axis = 0; axis < 3; axis++) {
      bounds.min[axis] = Math.min(bounds.min[axis], position[axis] - half[axis]);
      bounds.max[axis] = Math.max(bounds.max[axis], position[axis] + half[axis]);
    }
    signatures.push([
      String(part.shape || 'block').toLowerCase(),
      ...position.map(rounded),
      ...size.map(rounded),
      ...rotation.map(rounded)
    ].join('|'));
  }

  const duplicateGeometry = signatures.length - new Set(signatures).size;
  const hasBounds = Number.isFinite(bounds.min[0]);
  const spans = hasBounds
    ? bounds.max.map((value, index) => rounded(value - bounds.min[index]))
    : [0, 0, 0];

  const issues = [];
  if (invalidPositionParts > 0) issues.push(invalidPositionParts + ' piezas tienen posiciones XYZ ausentes, incompletas o no numéricas.');
  if (invalidSizeParts > 0) issues.push(invalidSizeParts + ' piezas tienen tamaños XYZ ausentes, incompletos o no positivos.');
  if (invalidRotationParts > 0) issues.push(invalidRotationParts + ' piezas tienen rotaciones XYZ incompletas o no numéricas.');
  if (duplicateNames > 0) issues.push(duplicateNames + ' piezas comparten nombres; usa nombres únicos para mantener el modelo editable.');
  if (outOfBoundsParts > 0) issues.push(outOfBoundsParts + ' piezas tienen coordenadas fuera del rango espacial seguro.');
  if (oversizedParts > 0) issues.push(oversizedParts + ' piezas superan 2048 studs en una dimensión.');
  if (microscopicParts > 0) issues.push(microscopicParts + ' piezas tienen dimensiones menores de 0.05 studs y pueden ser accidentales.');
  if (duplicateGeometry > Math.max(1, Math.floor(source.length * 0.1))) {
    issues.push('Hay demasiadas piezas geométricamente idénticas en la misma posición.');
  }

  return {
    metrics: {
      invalidPositionParts,
      invalidSizeParts,
      invalidRotationParts,
      duplicateNames,
      duplicateGeometry,
      outOfBoundsParts,
      oversizedParts,
      microscopicParts,
      orientedBounds: hasBounds ? {
        min: bounds.min.map(rounded),
        max: bounds.max.map(rounded),
        span: spans
      } : null
    },
    issues
  };
}

module.exports = { finiteVector3, getRotatedHalfExtents, inspectPartGeometry };
