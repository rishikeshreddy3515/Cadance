import { NativeModule, requireOptionalNativeModule } from 'expo';

/** One local clock hour of aggregated usage. Per-app data never crosses into JS. */
export interface HourlyUsageBucket {
  hour: number;
  totalForegroundMinutes: number;
  distractionMinutes: number;
  pickupCount: number;
}

export declare class DigitalWellbeingModule extends NativeModule {
  hasUsageAccessPermission(): boolean;
  openUsageAccessSettings(): void;
  getHourlyUsageBuckets(startMs: number, endMs: number, distractionPackages: string[]): Promise<HourlyUsageBucket[]>;
}

/** null in Expo Go, on iOS, and anywhere the native module isn't compiled in. */
export default requireOptionalNativeModule<DigitalWellbeingModule>('DigitalWellbeing');
