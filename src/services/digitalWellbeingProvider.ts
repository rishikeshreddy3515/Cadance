/**
 * Pluggable on-device screen-usage source for the adaptive energy engine.
 *
 * Pure TypeScript so it runs under `npm test`. A future native Android (UsageStatsManager) provider
 * implements the same interface and is installed with `setDigitalWellbeingProvider` — load any
 * native module lazily inside it.
 *
 * Privacy: usage buckets and package names stay on-device. They are never sent to Supabase or ai-schedule.
 */

import type { HourlyScreenUsage } from '../engine/adaptiveEnergyEngine.ts';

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

let activeProvider: DigitalWellbeingProvider = new NoOpDigitalWellbeingProvider();

export function getDigitalWellbeingProvider(): DigitalWellbeingProvider {
  return activeProvider;
}

export function setDigitalWellbeingProvider(provider: DigitalWellbeingProvider): void {
  activeProvider = provider;
}
