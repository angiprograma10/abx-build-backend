'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ensureRateBucketCapacity } = require('../server');

test('rate bucket capacity removes expired entries before admitting a new client', () => {
  const buckets = new Map([
    ['expired', { count: 1, resetAt: 99 }],
    ['active', { count: 1, resetAt: 200 }]
  ]);

  assert.equal(ensureRateBucketCapacity(buckets, 100, 2), true);
  assert.deepEqual([...buckets.keys()], ['active']);
});

test('rate bucket capacity refuses new entries when all slots are active', () => {
  const buckets = new Map([
    ['one', { count: 1, resetAt: 200 }],
    ['two', { count: 1, resetAt: 300 }]
  ]);

  assert.equal(ensureRateBucketCapacity(buckets, 100, 2), false);
  assert.equal(buckets.size, 2);
});

test('rate bucket capacity removes malformed entries and handles invalid maps safely', () => {
  const buckets = new Map([
    ['malformed', { count: 1, resetAt: Number.NaN }]
  ]);

  assert.equal(ensureRateBucketCapacity(buckets, 100, 1), true);
  assert.equal(buckets.size, 0);
  assert.equal(ensureRateBucketCapacity({}, 100, 1), false);
});
