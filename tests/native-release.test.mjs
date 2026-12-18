import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeReleaseEnabled, nativeClaimAllowed } from '../worker/nativeRelease.ts';

test('native release defaults to disabled for every branch', () => {
  for (const flag of [undefined, 'false', '', 'TRUE']) {
    assert.equal(nativeReleaseEnabled(flag, '["shop-a"]', 'shop-a'), false);
  }
  for (const ids of [undefined, '', '[]', '*', '{}', '["*"]', '["shop-a", "*"]', '["shop-a", 1]', '[" shop-a"]', 'bad json']) {
    assert.equal(nativeReleaseEnabled('true', ids, 'shop-a'), false);
  }
});

test('global switch and explicit exact branch approval are both required', () => {
  assert.equal(nativeReleaseEnabled('true', '["shop-a"]', 'shop-a'), true);
  assert.equal(nativeReleaseEnabled('true', '["shop-a"]', 'shop-b'), false);
  assert.equal(nativeReleaseEnabled('true', '["shop-a"]', 'SHOP-A'), false);
  assert.equal(nativeReleaseEnabled('true', '["shop-a","shop-b"]', 'shop-b'), true);
  assert.equal(nativeReleaseEnabled('false', '["shop-a","shop-b"]', 'shop-a'), false);
});

test('native protocol claims require an approved branch; legacy protocol remains compatible', () => {
  assert.equal(nativeClaimAllowed(3, true), true);
  assert.equal(nativeClaimAllowed(3, false), false);
  for (const version of [null, '3', 1, 2, 4, false]) {
    assert.equal(nativeClaimAllowed(version, true), false);
  }
  assert.equal(nativeClaimAllowed(undefined, false), true);
});
