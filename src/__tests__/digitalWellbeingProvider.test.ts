import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  AndroidDigitalWellbeingProvider,
  NoOpDigitalWellbeingProvider,
  createDigitalWellbeingProvider,
} from '../services/digitalWellbeingProvider.ts';
import type { DigitalWellbeingModule } from '../../modules/digital-wellbeing';

function fakeNative(overrides: Partial<DigitalWellbeingModule> = {}) {
  const calls: unknown[][] = [];
  const native = {
    hasUsageAccessPermission: () => true,
    openUsageAccessSettings: () => {},
    getHourlyUsageBuckets: async (...args: unknown[]) => {
      calls.push(args);
      return [{ hour: 9, totalForegroundMinutes: 20, distractionMinutes: 12, pickupCount: 6 }];
    },
    ...overrides,
  } as unknown as DigitalWellbeingModule;
  return { native, calls };
}

test('Factory: native provider only on Android with the module compiled in', () => {
  const { native } = fakeNative();
  assert.ok(createDigitalWellbeingProvider('android', native) instanceof AndroidDigitalWellbeingProvider);
  assert.ok(createDigitalWellbeingProvider('android', null) instanceof NoOpDigitalWellbeingProvider);
  assert.ok(createDigitalWellbeingProvider('ios', native) instanceof NoOpDigitalWellbeingProvider);
});

test('Android provider: queries the local-day window and passes buckets through', async () => {
  const { native, calls } = fakeNative();
  const provider = new AndroidDigitalWellbeingProvider(native);
  const rows = await provider.getHourlyUsageBuckets('2026-11-29', ['com.instagram.android']);
  assert.deepEqual(calls, [
    [new Date(2026, 10, 29).getTime(), new Date(2026, 10, 30).getTime(), ['com.instagram.android']],
  ]);
  assert.equal(rows[0].distractionMinutes, 12);
  assert.deepEqual(await provider.getHourlyUsageBuckets('garbage', []), []);
});

test('Android provider: a throwing native permission check (revoked/lost context) reads as not granted', async () => {
  const { native } = fakeNative({
    hasUsageAccessPermission: () => {
      throw new Error('ReactContextLost');
    },
    openUsageAccessSettings: () => {
      throw new Error('no activity');
    },
  });
  const provider = new AndroidDigitalWellbeingProvider(native);
  assert.equal(await provider.hasPermission(), false);
  await provider.openPermissionSettings(); // must not reject
});

test('Config plugin: adds PACKAGE_USAGE_STATS with tools:ignore once, and patches an existing entry', () => {
  const require = createRequire(import.meta.url);
  const { addUsageStatsPermission } = require('../../plugins/withUsageStatsPermission.js');
  const manifest = { manifest: { $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' } } } as any;
  addUsageStatsPermission(manifest);
  addUsageStatsPermission(manifest);
  assert.equal(manifest.manifest.$['xmlns:tools'], 'http://schemas.android.com/tools');
  assert.deepEqual(manifest.manifest['uses-permission'], [
    { $: { 'android:name': 'android.permission.PACKAGE_USAGE_STATS', 'tools:ignore': 'ProtectedPermissions' } },
  ]);

  const existing = {
    manifest: { $: {}, 'uses-permission': [{ $: { 'android:name': 'android.permission.PACKAGE_USAGE_STATS' } }] },
  } as any;
  addUsageStatsPermission(existing);
  assert.equal(existing.manifest['uses-permission'].length, 1);
  assert.equal(existing.manifest['uses-permission'][0].$['tools:ignore'], 'ProtectedPermissions');
});
