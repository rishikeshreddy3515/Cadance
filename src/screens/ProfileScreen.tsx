import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import appConfig from '../../app.json';
import {
  Bell,
  CalendarDays,
  Link2,
  Mail,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  User,
} from 'lucide-react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { TimeField } from '../components/common/TimeField';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import type { NavTab } from '../navigation/CadenceTabBar';
import { PillButton } from '../components/ui/PillButton';
import { Chip } from '../components/ui/Chip';
import { GradientFill } from '../components/ui/GradientFill';
import { RhythmSetupModal } from '../components/energy/RhythmSetupModal';
import { TimetableImportModal } from '../components/timetable/TimetableImportModal';
import { NotificationSettingsModal } from '../components/notifications/NotificationSettingsModal';
import { useAuthStore } from '../store/useAuthStore';
import { useEnergyStore } from '../store/useEnergyStore';
import { useAdaptiveEnergyStore } from '../store/useAdaptiveEnergyStore';
import { syncService, IntegrationStatusSummary } from '../services/syncService';
import { calculateCircadianPhases } from '../engine/circadianEngine';
import { decimalHourToTime, getDeviceTimezone, timeToDecimalHour } from '../utils/timezone';
import { computeSleepDurationHours } from '../utils/routinePersistence';
import {
  validateOvernightWindow,
  validateWakeAndBedtime,
} from '../utils/timePickerUtils';
import {
  buildFeedbackMailtoUrl,
  FALLBACK_APP_VERSION,
  FEEDBACK_EMAIL,
} from '../config/appInfo';
import type { RoutineModel } from '../types/energy';

interface ProfileScreenProps {
  onNavigateTab?: (tab: NavTab) => void;
  onAddTask?: () => void;
  onLongPressAi?: () => void;
  onOpenAuth?: () => void;
  onOpenConnect?: () => void;
  onResetOnboarding?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onOpenAuth,
  onOpenConnect,
  onResetOnboarding,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const bottomPad = useTabBarBottomPadding();
  const { user, profile, signOut } = useAuthStore();
  const { activeRoutineAtom, dailyBiometrics, setActiveRoutine } = useEnergyStore();

  const [showRhythmModal, setShowRhythmModal] = useState(false);
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [rhythmError, setRhythmError] = useState<string | null>(null);
  const [statusSummary, setStatusSummary] = useState<IntegrationStatusSummary | null>(null);

  useEffect(() => {
    syncService.getIntegrationStatus().then(setStatusSummary).catch(() => {});
  }, [user, profile]);

  const isGuest = profile?.isGuest ?? (user?.user_metadata?.isGuest ?? true);
  const userEmail = isGuest
    ? 'Local guest account'
    : user?.email || profile?.email || 'Signed in account';
  const timeZone = getDeviceTimezone();
  const phases = calculateCircadianPhases(activeRoutineAtom);

  const wakeTime = (activeRoutineAtom?.wakeTime || '06:30').slice(0, 5);
  const sleepTime = (activeRoutineAtom?.sleepTime || '22:30').slice(0, 5);
  const peakStart = (activeRoutineAtom?.peakStart || phases.morningPeakFocus.start).slice(0, 5);
  const peakEnd = (activeRoutineAtom?.peakEnd || phases.morningPeakFocus.end).slice(0, 5);
  const slumpStart = (activeRoutineAtom?.slumpStart || phases.postprandialDip.start).slice(0, 5);
  const slumpEnd = (activeRoutineAtom?.slumpEnd || phases.postprandialDip.end).slice(0, 5);
  const secondWindStart = (activeRoutineAtom?.secondWindStart || phases.afternoonPeak.start).slice(0, 5);
  const secondWindEnd = (activeRoutineAtom?.secondWindEnd || phases.afternoonPeak.end).slice(0, 5);
  const caffeineCutoff = (activeRoutineAtom?.caffeineCutoff || '14:00').slice(0, 5);
  const windDownTime = (activeRoutineAtom?.windDownTime || phases.melatoninOnset.start).slice(0, 5);

  const chronotypeLabel =
    activeRoutineAtom?.chronotype === 'EARLY_BIRD'
      ? 'Morning type'
      : activeRoutineAtom?.chronotype === 'NIGHT_OWL'
        ? 'Night type'
        : 'Balanced type';

  const saveRoutinePatch = (patch: Partial<RoutineModel>) => {
    const nextWake = patch.wakeTime || wakeTime;
    const nextSleep = patch.sleepTime || sleepTime;
    const sleepCheck = validateWakeAndBedtime(nextWake, nextSleep);
    if (!sleepCheck.valid) {
      setRhythmError(sleepCheck.error || 'Check wake time and bedtime.');
      return;
    }

    const nextPeakStart = patch.peakStart || peakStart;
    const nextPeakEnd = patch.peakEnd || peakEnd;
    if (!validateOvernightWindow(nextPeakStart, nextPeakEnd).valid) {
      setRhythmError('Best focus start and end times cannot be identical.');
      return;
    }

    const nextSlumpStart = patch.slumpStart || slumpStart;
    const nextSlumpEnd = patch.slumpEnd || slumpEnd;
    if (!validateOvernightWindow(nextSlumpStart, nextSlumpEnd).valid) {
      setRhythmError('Low-energy start and end times cannot be identical.');
      return;
    }

    const nextSecondStart = patch.secondWindStart || secondWindStart;
    const nextSecondEnd = patch.secondWindEnd || secondWindEnd;
    if (!validateOvernightWindow(nextSecondStart, nextSecondEnd).valid) {
      setRhythmError('Second boost start and end times cannot be identical.');
      return;
    }

    setRhythmError(null);
    const nextWindDown =
      patch.windDownTime ||
      (patch.sleepTime ? decimalHourToTime(timeToDecimalHour(nextSleep) - 1.0) : windDownTime);
    const nowIso = new Date().toISOString();

    void setActiveRoutine({
      ...activeRoutineAtom,
      ...patch,
      wakeTime: nextWake,
      wake_time: `${nextWake}:00`,
      sleepTime: nextSleep,
      sleep_time: `${nextSleep}:00`,
      windDownTime: nextWindDown,
      wind_down_time: `${nextWindDown}:00`,
      peakStart: nextPeakStart,
      peak_start: `${nextPeakStart}:00`,
      peakEnd: nextPeakEnd,
      peak_end: `${nextPeakEnd}:00`,
      slumpStart: nextSlumpStart,
      slump_start: `${nextSlumpStart}:00`,
      slumpEnd: nextSlumpEnd,
      slump_end: `${nextSlumpEnd}:00`,
      secondWindStart: nextSecondStart,
      second_wind_start: `${nextSecondStart}:00`,
      secondWindEnd: nextSecondEnd,
      second_wind_end: `${nextSecondEnd}:00`,
      caffeineCutoff: patch.caffeineCutoff || caffeineCutoff,
      caffeine_cutoff: `${patch.caffeineCutoff || caffeineCutoff}:00`,
      targetSleepHours: computeSleepDurationHours(nextWake, nextSleep),
      isDefault: false,
      updatedAt: nowIso,
      updated_at: nowIso,
    });
  };

  const handleSyncAll = async () => {
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await syncService.syncAll();
      const updatedSummary = await syncService.getIntegrationStatus();
      setStatusSummary(updatedSummary);

      const parts: string[] = [];
      parts.push(`Health: ${res.healthStatus}`);
      if (res.gcalStatus === 'connected') {
        parts.push(`Calendar: ${res.eventsCount} events synced`);
      } else if (res.gcalError) {
        parts.push(`Calendar: ${res.gcalError}`);
      } else {
        parts.push('Calendar: Not connected');
      }
      setSyncMessage(parts.join(' · '));
    } catch (e: any) {
      setSyncMessage(e?.message || 'Sync encountered an error.');
    } finally {
      setIsSyncing(false);
    }
  };

  const cardStyle = { backgroundColor: theme.cardGlassBg, borderColor: theme.cardGlassBorder };
  const hasHealthData = dailyBiometrics?.source === 'measured';
  const sleepMetric =
    hasHealthData && typeof dailyBiometrics?.sleepHours === 'number'
      ? `${dailyBiometrics.sleepHours.toFixed(1)}h`
      : '—';
  const hrvMetric =
    hasHealthData && typeof dailyBiometrics?.hrvMs === 'number'
      ? `${Math.round(dailyBiometrics.hrvMs)} ms`
      : '—';
  const hrMetric =
    hasHealthData && typeof dailyBiometrics?.restingHrBpm === 'number'
      ? `${Math.round(dailyBiometrics.restingHrBpm)} bpm`
      : '—';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topHeaderRow}>
          <Text accessibilityRole="header" style={[styles.screenHeading, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
            Me
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            style={[styles.iconBtn, cardStyle]}
            onPress={toggleTheme}
            activeOpacity={0.8}
          >
            {isDark ? (
              <Moon size={18} color={theme.text} strokeWidth={2} />
            ) : (
              <Sun size={18} color={theme.text} strokeWidth={2} />
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, cardStyle]}>
            <View style={styles.userHeaderRow}>
              <View style={styles.accountIconBox}>
                <GradientFill stops={theme.accentGradient} />
                <User size={22} color={theme.onAccent} strokeWidth={2.2} />
              </View>

              <View style={styles.userInfoCol}>
                <Text style={[styles.userNameText, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {userEmail}
                </Text>
                <Chip tone="sky" label={`${isGuest ? 'Local only' : 'Cloud synced'} · ${timeZone}`} />
              </View>
            </View>

            {isGuest ? (
              <PillButton label="Sign in or create account" onPress={onOpenAuth} />
            ) : (
              <PillButton label="Sign out" variant="danger" onPress={signOut} />
            )}
          </View>

          <View style={[styles.card, cardStyle]}>
            <View style={styles.cardTitleRow}>
              <View style={{ flex: 1 }}>
                <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  My rhythm
                </Text>
                <Text style={[styles.rhythmMeta, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  {chronotypeLabel}
                </Text>
              </View>

              <PillButton
                label="Customize"
                icon={SlidersHorizontal}
                variant="tonal"
                accessibilityLabel="Customize energy profile"
                onPress={() => setShowRhythmModal(true)}
              />
            </View>

            {rhythmError ? (
              <Text style={[styles.rhythmErrorText, { color: theme.error, fontFamily: FONTS.urbanistMedium }]}>
                {rhythmError}
              </Text>
            ) : null}

            <View style={styles.rhythmList}>
              <TimeField
                label="Wake time"
                value={wakeTime}
                onChange={(v) => saveRoutinePatch({ wakeTime: v })}
              />
              <TimeField
                label="Bedtime"
                value={sleepTime}
                onChange={(v) => saveRoutinePatch({ sleepTime: v })}
              />

              <Text style={[styles.windowGroupLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                Best focus time
              </Text>
              <View style={styles.pairRow}>
                <View style={{ flex: 1 }}>
                  <TimeField
                    compact
                    label="Start"
                    value={peakStart}
                    accentColor={theme.indicators.peak}
                    onChange={(v) => saveRoutinePatch({ peakStart: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TimeField
                    compact
                    label="End"
                    value={peakEnd}
                    accentColor={theme.indicators.peak}
                    onChange={(v) => saveRoutinePatch({ peakEnd: v })}
                  />
                </View>
              </View>

              <Text style={[styles.windowGroupLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                Low-energy time
              </Text>
              <View style={styles.pairRow}>
                <View style={{ flex: 1 }}>
                  <TimeField
                    compact
                    label="Start"
                    value={slumpStart}
                    accentColor={theme.indicators.slump}
                    onChange={(v) => saveRoutinePatch({ slumpStart: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TimeField
                    compact
                    label="End"
                    value={slumpEnd}
                    accentColor={theme.indicators.slump}
                    onChange={(v) => saveRoutinePatch({ slumpEnd: v })}
                  />
                </View>
              </View>

              <Text style={[styles.windowGroupLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                Second boost
              </Text>
              <View style={styles.pairRow}>
                <View style={{ flex: 1 }}>
                  <TimeField
                    compact
                    label="Start"
                    value={secondWindStart}
                    onChange={(v) => saveRoutinePatch({ secondWindStart: v })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <TimeField
                    compact
                    label="End"
                    value={secondWindEnd}
                    onChange={(v) => saveRoutinePatch({ secondWindEnd: v })}
                  />
                </View>
              </View>

              <TimeField
                label="Caffeine cutoff"
                value={caffeineCutoff}
                accentColor={theme.indicators.caffeineCutoff}
                onChange={(v) => saveRoutinePatch({ caffeineCutoff: v })}
              />
              <TimeField
                label="Wind-down"
                value={windDownTime}
                onChange={(v) => saveRoutinePatch({ windDownTime: v })}
              />
            </View>

            <PillButton
              label="Reset learned energy rhythm"
              variant="outline"
              style={styles.resetRhythmBtn}
              accessibilityLabel="Reset learned energy rhythm to your wake and sleep baseline"
              onPress={() =>
                Alert.alert(
                  'Reset learned rhythm?',
                  'Cadence will forget the focus patterns it learned on this phone and go back to your wake and sleep times.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Reset',
                      style: 'destructive',
                      onPress: () => void useAdaptiveEnergyStore.getState().resetLearnedRhythm(),
                    },
                  ]
                )
              }
            />
          </View>

          <View style={[styles.card, cardStyle]}>
            <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              Connections
            </Text>
            <Text style={[styles.cardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              Health Connect: {statusSummary?.health.available ? 'Ready' : statusSummary?.health.reason || 'Unavailable'} · Calendar:{' '}
              {statusSummary?.gcal.status === 'connected'
                ? statusSummary.gcal.calendarTitle || 'Connected'
                : statusSummary?.gcal.status === 'blocked'
                  ? 'Blocked in Settings'
                  : statusSummary?.gcal.status === 'denied'
                    ? 'Permission denied'
                    : 'Not connected'}
            </Text>

            <View style={styles.biometricsStrip}>
              <View style={[styles.bioTile, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.bioLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>Sleep</Text>
                <Text style={[styles.bioVal, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {sleepMetric}
                </Text>
              </View>
              <View style={[styles.bioTile, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.bioLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>HRV</Text>
                <Text style={[styles.bioVal, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {hrvMetric}
                </Text>
              </View>
              <View style={[styles.bioTile, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.bioLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>Resting HR</Text>
                <Text style={[styles.bioVal, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {hrMetric}
                </Text>
              </View>
            </View>

            {syncMessage ? (
              <View style={[styles.syncFeedbackBox, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}>
                <Text style={[styles.syncFeedbackText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>{syncMessage}</Text>
              </View>
            ) : null}

            <View style={styles.integrationBtns}>
              <PillButton
                label="Sync now"
                icon={RefreshCw}
                variant="tonal"
                grow
                loading={isSyncing}
                accessibilityLabel="Sync health and calendar sources"
                onPress={handleSyncAll}
              />
              {onOpenConnect ? (
                <PillButton
                  label="Connections"
                  icon={Link2}
                  variant="tonal"
                  grow
                  accessibilityLabel="Manage connections"
                  onPress={onOpenConnect}
                />
              ) : null}
            </View>

            <View style={styles.stackedBtns}>
              <PillButton
                label="Import timetable"
                icon={CalendarDays}
                variant="outline"
                accessibilityLabel="Import or manage class timetable"
                onPress={() => setShowTimetableModal(true)}
              />
              <PillButton
                label="Notifications and quiet hours"
                icon={Bell}
                variant="outline"
                accessibilityLabel="Notification and quiet hours settings"
                onPress={() => setShowNotificationModal(true)}
              />
            </View>
          </View>

          <View style={[styles.card, cardStyle]}>
            <Text accessibilityRole="header" style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              About and feedback
            </Text>
            <Text style={[styles.cardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              Send notes on what felt easy, confusing, or broken.
            </Text>

            <PillButton
              label="Send feedback"
              icon={Mail}
              variant="tonal"
              accessibilityLabel="Send feedback by email"
              onPress={() => {
                const version = appConfig.expo?.version || FALLBACK_APP_VERSION;
                const url = buildFeedbackMailtoUrl(version, Platform.OS);
                Linking.openURL(url).catch(() => {
                  Alert.alert('Send feedback', `Email feedback anytime to ${FEEDBACK_EMAIL}`);
                });
              }}
            />

            <View style={styles.versionRow}>
              <Text style={[styles.versionLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                App version
              </Text>
              <Text style={[styles.versionValue, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                {appConfig.expo?.version || FALLBACK_APP_VERSION}
              </Text>
            </View>
          </View>

          {onResetOnboarding ? (
            <PillButton
              label="Run initial setup again"
              variant="outline"
              accessibilityLabel="Re-run setup flow"
              onPress={onResetOnboarding}
            />
          ) : null}
        </ScrollView>

        <RhythmSetupModal
          visible={showRhythmModal}
          onClose={() => setShowRhythmModal(false)}
        />
        <TimetableImportModal
          visible={showTimetableModal}
          onClose={() => setShowTimetableModal(false)}
        />
        <NotificationSettingsModal
          visible={showNotificationModal}
          onClose={() => setShowNotificationModal(false)}
        />
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 4 : 0,
  },
  topHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  screenHeading: { fontSize: 32, letterSpacing: -0.5 },
  iconBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 14,
  },
  card: { borderRadius: 26, borderWidth: 1, padding: 18 },
  userHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  accountIconBox: {
    width: 52,
    height: 52,
    borderRadius: 26,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userInfoCol: { flex: 1, gap: 6 },
  userNameText: { fontSize: 16.5 },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  cardTitle: { fontSize: 20, letterSpacing: -0.2 },
  rhythmMeta: { fontSize: 13.5, marginTop: 2 },
  rhythmErrorText: {
    fontSize: 13,
    marginBottom: 10,
  },
  rhythmList: { gap: 10 },
  resetRhythmBtn: { marginTop: 14 },
  windowGroupLabel: { fontSize: 13, marginTop: 6 },
  pairRow: { flexDirection: 'row', gap: 10 },
  cardSubtitle: { fontSize: 13.5, marginTop: 4, marginBottom: 14, lineHeight: 19 },
  biometricsStrip: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  bioTile: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: 'flex-start',
    gap: 4,
  },
  bioLabel: { fontSize: 12 },
  bioVal: { fontSize: 17 },
  syncFeedbackBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    marginBottom: 12,
  },
  syncFeedbackText: { fontSize: 13, lineHeight: 18 },
  integrationBtns: { flexDirection: 'row', gap: 10 },
  stackedBtns: { gap: 10, marginTop: 10 },
  versionRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  versionLabel: { fontSize: 13 },
  versionValue: { fontSize: 13.5 },
});
