import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeInsets } from '../components/common/SafeArea';
import { useTheme } from '../theme/useTheme';
import { FONTS } from '../theme/typography';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { supabase, getAuthenticatedSupabaseUser } from '../api/supabaseClient';
import { STORAGE_KEYS, storage } from '../utils/storage';
import { useAuthStore } from '../store/useAuthStore';
import { useEnergyStore } from '../store/useEnergyStore';
import { RoutineModel } from '../types/energy';
import { calculateCircadianPhases } from '../engine/circadianEngine';
import { decimalHourToTime, getDeviceTimezone, timeToDecimalHour } from '../utils/timezone';
import {
  computeCaffeineCutoffTime,
  computeSleepDurationHours,
  normalizeRoutineHHMM,
} from '../utils/routinePersistence';

interface OnboardingScreenProps {
  onComplete?: () => void;
  onOpenAuth?: () => void;
}

export type ChronotypePreference = 'morning' | 'afternoon' | 'evening';

const WAKE_TIMES = ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00'];
const SLEEP_TIMES = ['21:00', '21:30', '22:00', '22:30', '23:00', '23:30', '00:00', '00:30'];

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  onComplete,
  onOpenAuth,
}) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const { activeRoutineAtom, setActiveRoutine, fetchCircadianData } = useEnergyStore();

  const [wakeTime, setWakeTime] = useState(() =>
    normalizeRoutineHHMM(activeRoutineAtom?.wakeTime || activeRoutineAtom?.wake_time, '06:30')
  );
  const [sleepTime, setSleepTime] = useState(() =>
    normalizeRoutineHHMM(activeRoutineAtom?.sleepTime || activeRoutineAtom?.sleep_time, '22:30')
  );
  const [chronotypePref, setChronotypePref] = useState<ChronotypePreference>(() =>
    activeRoutineAtom?.chronotype === 'EARLY_BIRD'
      ? 'morning'
      : activeRoutineAtom?.chronotype === 'NIGHT_OWL'
      ? 'evening'
      : 'afternoon'
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const chronoCategory =
    chronotypePref === 'morning'
      ? 'EARLY_BIRD'
      : chronotypePref === 'evening'
      ? 'NIGHT_OWL'
      : 'MODERATE';

  // Single unified circadian phase derivation
  const calculatedWindows = useMemo(() => {
    const sleepH = timeToDecimalHour(sleepTime);
    const windDownTime = decimalHourToTime(sleepH - 1.0);
    const caffeineCutoff = computeCaffeineCutoffTime(wakeTime, sleepTime, 8.5);

    const previewModel: RoutineModel = {
      id: 'preview',
      wakeTime,
      sleepTime,
      windDownTime,
      caffeineCutoff,
      chronotype: chronoCategory,
    };

    const phases = calculateCircadianPhases(previewModel);

    return {
      peakStart: phases.morningPeakFocus.start,
      peakEnd: phases.morningPeakFocus.end,
      slumpStart: phases.postprandialDip.start,
      slumpEnd: phases.postprandialDip.end,
      caffeineCutoff,
      secondWindStart: phases.afternoonPeak.start,
      secondWindEnd: phases.afternoonPeak.end,
      windDownTime,
    };
  }, [wakeTime, sleepTime, chronoCategory]);

  const handleFinishOnboarding = async () => {
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const realUser = await getAuthenticatedSupabaseUser();
      const activeUserId = realUser?.id || 'guest-local';
      const timeZone = getDeviceTimezone();

      const targetSleepHours = computeSleepDurationHours(wakeTime, sleepTime);
      const nowIso = new Date().toISOString();

      const localRoutine: RoutineModel = {
        id: `routine-${activeUserId}`,
        userId: activeUserId,
        user_id: activeUserId,
        name: 'Personalized Circadian Routine',
        wakeTime,
        wake_time: `${wakeTime}:00`,
        sleepTime,
        sleep_time: `${sleepTime}:00`,
        windDownTime: calculatedWindows.windDownTime,
        wind_down_time: `${calculatedWindows.windDownTime}:00`,
        peakStart: calculatedWindows.peakStart,
        peak_start: `${calculatedWindows.peakStart}:00`,
        peakEnd: calculatedWindows.peakEnd,
        peak_end: `${calculatedWindows.peakEnd}:00`,
        slumpStart: calculatedWindows.slumpStart,
        slump_start: `${calculatedWindows.slumpStart}:00`,
        slumpEnd: calculatedWindows.slumpEnd,
        slump_end: `${calculatedWindows.slumpEnd}:00`,
        caffeineCutoff: calculatedWindows.caffeineCutoff,
        caffeine_cutoff: `${calculatedWindows.caffeineCutoff}:00`,
        secondWindStart: calculatedWindows.secondWindStart,
        second_wind_start: `${calculatedWindows.secondWindStart}:00`,
        secondWindEnd: calculatedWindows.secondWindEnd,
        second_wind_end: `${calculatedWindows.secondWindEnd}:00`,
        targetSleepHours,
        target_sleep_hours: targetSleepHours,
        chronotype: chronoCategory,
        selected_boosters: ['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
        isDefault: false,
        updatedAt: nowIso,
        updated_at: nowIso,
      };

      // Saves locally AND persists to Supabase routines only if real authenticated user
      await setActiveRoutine(localRoutine);

      if (realUser) {
        try {
          await supabase
            .from('profiles')
            .update({
              has_completed_onboarding: true,
              timezone: timeZone,
              updated_at: new Date().toISOString(),
            })
            .eq('id', realUser.id);
        } catch {}
      }

      await storage.set(STORAGE_KEYS.hasCompletedOnboarding, true);
      await fetchCircadianData();

      useAuthStore.setState((prev) => ({
        profile: prev.profile
          ? { ...prev.profile, has_completed_onboarding: true, timezone: timeZone }
          : null,
      }));

      onComplete?.();
    } catch {
      setSubmitError('Could not save your circadian routine. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#111510' : theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Brand Header */}
          <View style={styles.headerBlock}>
            <View style={styles.topRow}>
              <Text style={[styles.brandLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                CADENCE · BIO-ADAPTIVE ONBOARDING
              </Text>
              {onOpenAuth && (
                <TouchableOpacity
                  style={[styles.signInPill, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                  onPress={onOpenAuth}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.signInPillText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                    Sign In
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={[styles.heading, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
              Personalize your rhythm
            </Text>
            <Text style={[styles.subheading, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              Tell us your natural wake and sleep habits so Cadence can align tasks with your peak focus hours.
            </Text>
          </View>

          {/* Question 1 */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.questionHeader}>
              <Text style={[styles.questionNumber, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                QUESTION 1 OF 3
              </Text>
              <Text style={[styles.questionTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Natural wake time
              </Text>
              <Text style={[styles.questionDesc, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                What time do you usually open your eyes and start your day?
              </Text>
            </View>

            <View style={styles.chipsRow}>
              {WAKE_TIMES.map((time) => {
                const isSelected = wakeTime === time;
                return (
                  <TouchableOpacity
                    key={time}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: isSelected
                          ? theme.primaryOlive
                          : isDark
                          ? 'rgba(255, 255, 255, 0.05)'
                          : '#EDE9DF',
                        borderColor: isSelected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                    onPress={() => setWakeTime(time)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: isSelected ? '#0A0B0D' : theme.text,
                          fontFamily: isSelected ? FONTS.dotoBold : FONTS.urbanistMedium,
                        },
                      ]}
                    >
                      {time}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Question 2 */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.questionHeader}>
              <Text style={[styles.questionNumber, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                QUESTION 2 OF 3
              </Text>
              <Text style={[styles.questionTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Usual bedtime
              </Text>
              <Text style={[styles.questionDesc, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                What time do you usually fall asleep?
              </Text>
            </View>

            <View style={styles.chipsRow}>
              {SLEEP_TIMES.map((time) => {
                const isSelected = sleepTime === time;
                return (
                  <TouchableOpacity
                    key={time}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: isSelected
                          ? theme.primaryOlive
                          : isDark
                          ? 'rgba(255, 255, 255, 0.05)'
                          : '#EDE9DF',
                        borderColor: isSelected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                    onPress={() => setSleepTime(time)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        {
                          color: isSelected ? '#0A0B0D' : theme.text,
                          fontFamily: isSelected ? FONTS.dotoBold : FONTS.urbanistMedium,
                        },
                      ]}
                    >
                      {time}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Question 3 */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.questionHeader}>
              <Text style={[styles.questionNumber, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                QUESTION 3 OF 3
              </Text>
              <Text style={[styles.questionTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Peak energy preference
              </Text>
              <Text style={[styles.questionDesc, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                When do you feel most alert, focused, and mentally energized?
              </Text>
            </View>

            <View style={styles.chronotypeList}>
              {[
                {
                  key: 'morning' as const,
                  icon: '🌅',
                  label: 'Morning (Early Bird)',
                  desc: 'Sharpest focus 2 to 4.5 hours after waking. Ready to tackle deep work before lunch.',
                },
                {
                  key: 'afternoon' as const,
                  icon: '☀️',
                  label: 'Afternoon (Intermediate)',
                  desc: 'Balanced diurnal rhythm. Peak cognitive stamina surges mid-morning through early afternoon.',
                },
                {
                  key: 'evening' as const,
                  icon: '🌙',
                  label: 'Evening (Night Owl)',
                  desc: 'Slow initial morning wake-up. Mental flow and creativity peak in late afternoon and night.',
                },
              ].map((item) => {
                const isSelected = chronotypePref === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.chronotypeCard,
                      {
                        backgroundColor: isSelected
                          ? isDark
                            ? 'rgba(56, 225, 176, 0.12)'
                            : 'rgba(91, 138, 60, 0.12)'
                          : isDark
                          ? 'rgba(255, 255, 255, 0.04)'
                          : '#EDE9DF',
                        borderColor: isSelected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                    onPress={() => setChronotypePref(item.key)}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.chronoIcon}>{item.icon}</Text>
                    <View style={styles.chronoInfo}>
                      <Text style={[styles.chronoLabel, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                        {item.label}
                      </Text>
                      <Text style={[styles.chronoDesc, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                        {item.desc}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Preview */}
          <View style={[styles.previewCard, { backgroundColor: theme.primarySurface, borderColor: theme.primaryOlive }]}>
            <View style={styles.previewHeaderRow}>
              <View>
                <Text style={[styles.previewBadgeText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  ✨ CALCULATED BIOLOGICAL INTERVALS
                </Text>
                <Text style={[styles.previewTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  Your Personalized Daily Rhythm
                </Text>
              </View>
            </View>

            <View style={styles.intervalsGrid}>
              <View style={[styles.intervalRow, { borderBottomColor: theme.border }]}>
                <View style={styles.intervalLeft}>
                  <View style={[styles.indicatorDot, { backgroundColor: '#38BDF8' }]} />
                  <Text style={[styles.intervalLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Peak Focus Window
                  </Text>
                </View>
                <Text style={[styles.intervalValue, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                  {calculatedWindows.peakStart} – {calculatedWindows.peakEnd}
                </Text>
              </View>

              <View style={[styles.intervalRow, { borderBottomColor: theme.border }]}>
                <View style={styles.intervalLeft}>
                  <View style={[styles.indicatorDot, { backgroundColor: '#F59E0B' }]} />
                  <Text style={[styles.intervalLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Energy Slump Window
                  </Text>
                </View>
                <Text style={[styles.intervalValue, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                  {calculatedWindows.slumpStart} – {calculatedWindows.slumpEnd}
                </Text>
              </View>

              <View style={[styles.intervalRow, { borderBottomColor: theme.border }]}>
                <View style={styles.intervalLeft}>
                  <View style={[styles.indicatorDot, { backgroundColor: '#EF4444' }]} />
                  <Text style={[styles.intervalLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Caffeine Cutoff
                  </Text>
                </View>
                <Text style={[styles.intervalValue, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                  {calculatedWindows.caffeineCutoff}
                </Text>
              </View>

              <View style={[styles.intervalRow, { borderBottomWidth: 0 }]}>
                <View style={styles.intervalLeft}>
                  <View style={[styles.indicatorDot, { backgroundColor: '#34D399' }]} />
                  <Text style={[styles.intervalLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Second Wind Window
                  </Text>
                </View>
                <Text style={[styles.intervalValue, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                  {calculatedWindows.secondWindStart} – {calculatedWindows.secondWindEnd}
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>

        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: isDark ? '#111510' : theme.background,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          {submitError ? (
            <View
              accessibilityLiveRegion="polite"
              style={{
                backgroundColor: 'rgba(239, 68, 68, 0.14)',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
                marginBottom: 10,
                borderWidth: 1,
                borderColor: 'rgba(239, 68, 68, 0.35)',
              }}
            >
              <Text
                style={{
                  color: '#F87171',
                  fontSize: 12,
                  fontFamily: FONTS.urbanistMedium,
                }}
              >
                {submitError}
              </Text>
            </View>
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Build my bio-adaptive schedule"
            style={[styles.primaryButton, { backgroundColor: theme.primaryOlive }]}
            onPress={handleFinishOnboarding}
            disabled={isSubmitting}
            activeOpacity={0.88}
          >
            {isSubmitting ? (
              <ActivityIndicator color="#0A0B0D" />
            ) : (
              <Text style={[styles.primaryButtonText, { fontFamily: FONTS.urbanistBold }]}>
                Build My Bio-Adaptive Schedule →
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 0,
  },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 16,
  },
  headerBlock: { marginBottom: 8 },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  brandLabel: {
    fontSize: 11.5,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  signInPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  signInPillText: { fontSize: 12 },
  heading: { fontSize: 32, lineHeight: 38, marginBottom: 8 },
  subheading: { fontSize: 14, lineHeight: 20 },
  card: { borderRadius: 22, borderWidth: 1, padding: 18 },
  questionHeader: { marginBottom: 14 },
  questionNumber: { fontSize: 11, letterSpacing: 1.2, marginBottom: 4 },
  questionTitle: { fontSize: 18, marginBottom: 4 },
  questionDesc: { fontSize: 13, lineHeight: 18 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    minWidth: 68,
    alignItems: 'center',
  },
  chipText: { fontSize: 13 },
  chronotypeList: { gap: 10 },
  chronotypeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  chronoIcon: { fontSize: 24, marginTop: 2 },
  chronoInfo: { flex: 1 },
  chronoLabel: { fontSize: 15, marginBottom: 2 },
  chronoDesc: { fontSize: 12.5, lineHeight: 17 },
  previewCard: { borderRadius: 22, borderWidth: 1.5, padding: 18 },
  previewHeaderRow: { marginBottom: 14 },
  previewBadgeText: { fontSize: 11, letterSpacing: 1.2, marginBottom: 2 },
  previewTitle: { fontSize: 17 },
  intervalsGrid: { gap: 2 },
  intervalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  intervalLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  indicatorDot: { width: 8, height: 8, borderRadius: 4 },
  intervalLabel: { fontSize: 13 },
  intervalValue: { fontSize: 13 },
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  primaryButton: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryButtonText: { fontSize: 16, color: '#0A0B0D' },
});
