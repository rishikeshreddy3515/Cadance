/**
 * Pluggable on-device screen-usage source for the adaptive energy engine.
 *
 * Pure TypeScript so it runs under `npm test`: the native module (`modules/digital-wellbeing`, Android
 * UsageStatsManager) is only referenced as a type here and is injected by the store via
 * `createDigitalWellbeingProvider`.
 *
 * Privacy: usage buckets and package names stay on-device. They are never sent to Supabase or ai-schedule.
 */

import type { HourlyScreenUsage } from '../engine/adaptiveEnergyEngine.ts';
import type { DigitalWellbeingModule } from '../../modules/digital-wellbeing';

export type { HourlyScreenUsage };

export interface DigitalWellbeingProvider {
  isSupported(): boolean;
  hasPermission(): Promise<boolean>;
  openPermissionSettings(): Promise<void>;
  getHourlyUsageBuckets(dateIso: string, distractionPackages: string[]): Promise<HourlyScreenUsage[]>;
}

/** Editable default list of common distraction apps (Android package IDs). */
export const DEFAULT_DISTRACTION_PACKAGES: readonly string[] = [
  'com.instagram.android',
  'com.google.android.youtube',
  'com.reddit.frontpage',
  'com.twitter.android',
  'com.snapchat.android',
  'com.zhiliaoapp.musically',
  'com.facebook.katana',
];

/** Safe default for Expo Go, iOS, and when permission is not granted. */
export class NoOpDigitalWellbeingProvider implements DigitalWellbeingProvider {
  isSupported(): boolean {
    return false;
  }
  async hasPermission(): Promise<boolean> {
    return false;
  }
  async openPermissionSettings(): Promise<void> {}
  async getHourlyUsageBuckets(_dateIso: string, _distractionPackages: string[]): Promise<HourlyScreenUsage[]> {
    return [];
  }
}

/** Deterministic fixture provider for tests and dev builds, before the native module exists. */
export class MockDigitalWellbeingProvider implements DigitalWellbeingProvider {
  private readonly fixture: Record<string, HourlyScreenUsage[]>;

  constructor(fixture: Record<string, HourlyScreenUsage[]> = {}) {
    this.fixture = fixture;
  }
  isSupported(): boolean {
    return true;
  }
  async hasPermission(): Promise<boolean> {
    return true;
  }
  async openPermissionSettings(): Promise<void> {}
  // shortcut: fixture is keyed by date only and ignores the package list; real providers must filter by it
  async getHourlyUsageBuckets(dateIso: string, _distractionPackages: string[]): Promise<HourlyScreenUsage[]> {
    return (this.fixture[dateIso] ?? []).map((row) => ({ ...row }));
  }
}

/** Backed by the local Kotlin module, which aggregates per hour natively and returns no per-app data. */
export class AndroidDigitalWellbeingProvider implements DigitalWellbeingProvider {
  private readonly native: DigitalWellbeingModule;

  constructor(native: DigitalWellbeingModule) {
    this.native = native;
  }
  isSupported(): boolean {
    return true;
  }
  async hasPermission(): Promise<boolean> {
    try {
      return this.native.hasUsageAccessPermission();
    } catch {
      return false;
    }
  }
  async openPermissionSettings(): Promise<void> {
    try {
      this.native.openUsageAccessSettings();
    } catch {
      // No settings activity on this device; the UI keeps showing "Permission needed"
    }
  }
  // Errors propagate on purpose: a failed read must not be ingested as a zero-usage hour
  async getHourlyUsageBuckets(dateIso: string, distractionPackages: string[]): Promise<HourlyScreenUsage[]> {
    const [y, m, d] = dateIso.split('-').map(Number);
    // Local-day window in the device timezone, the same zone Kotlin buckets hours in (DST-safe)
    const startMs = new Date(y, m - 1, d).getTime();
    const endMs = new Date(y, m - 1, d + 1).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return [];
    return this.native.getHourlyUsageBuckets(startMs, endMs, distractionPackages);
  }
}

/** Android + compiled-in native module → real provider; Expo Go, iOS, and Node tests → no-op. */
export function createDigitalWellbeingProvider(
  os: string,
  native: DigitalWellbeingModule | null | undefined
): DigitalWellbeingProvider {
  return os === 'android' && native ? new AndroidDigitalWellbeingProvider(native) : new NoOpDigitalWellbeingProvider();
}

let activeProvider: DigitalWellbeingProvider = new NoOpDigitalWellbeingProvider();

export function getDigitalWellbeingProvider(): DigitalWellbeingProvider {
  return activeProvider;
}

export function setDigitalWellbeingProvider(provider: DigitalWellbeingProvider): void {
  activeProvider = provider;
}
