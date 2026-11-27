import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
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
import Constants from 'expo-constants';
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
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import { RhythmSetupModal } from '../components/energy/RhythmSetupModal';
import { TimetableImportModal } from '../components/timetable/TimetableImportModal';
import { NotificationSettingsModal } from '../components/notifications/NotificationSettingsModal';
import { useAuthStore } from '../store/useAuthStore';
import { useEnergyStore } from '../store/useEnergyStore';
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
  onNavigateTab,
  onAddTask,
  onLongPressAi,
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
          <Text style={[styles.screenHeading, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            Me
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            style={[styles.iconBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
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
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.userHeaderRow}>
              <View style={[styles.accountIconBox, { backgroundColor: theme.primaryOlive }]}>
                <User size={22} color={theme.onPrimaryOlive} strokeWidth={2.2} />
              </View>

              <View style={styles.userInfoCol}>
                <Text style={[styles.userNameText, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {userEmail}
                </Text>
                <View style={styles.badgeRow}>
                  <View style={[styles.userBadge, { backgroundColor: theme.secondarySurface }]}>
                    <Text style={[styles.userBadgeText, { color: theme.secondaryText }]}>
                      {isGuest ? 'LOCAL ONLY' : 'CLOUD SYNCED'} · {timeZone}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {isGuest ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Sign in or create account"
                style={[styles.primaryActionBtn, { backgroundColor: theme.primaryOlive }]}
                onPress={onOpenAuth}
                activeOpacity={0.85}
              >
                <Text style={[styles.primaryActionBtnText, { color: theme.onPrimaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  Sign in or create account
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Sign out"
                style={[styles.signOutBtn, { borderColor: theme.border }]}
                onPress={signOut}
                activeOpacity={0.8}
              >
                <Text style={[styles.signOutBtnText, { color: theme.error, fontFamily: FONTS.urbanistSemiBold }]}>
                  Sign out
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.cardTitleRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  My rhythm
                </Text>
                <Text style={[styles.rhythmMeta, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  {chronotypeLabel}
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Customize energy profile"
                style={[styles.editPill, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                onPress={() => setShowRhythmModal(true)}
                activeOpacity={0.8}
              >
                <SlidersHorizontal size={14} color={theme.primaryOlive} strokeWidth={2.2} />
                <Text style={[styles.editPillText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  Customize
                </Text>
              </TouchableOpacity>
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
          </View>

          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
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
                <Text style={[styles.bioLabel, { color: theme.secondaryText }]}>Sleep</Text>
                <Text style={[styles.bioVal, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {sleepMetric}
                </Text>
              </View>
              <View style={[styles.bioTile, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.bioLabel, { color: theme.secondaryText }]}>HRV</Text>
                <Text style={[styles.bioVal, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {hrvMetric}
                </Text>
              </View>
              <View style={[styles.bioTile, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.bioLabel, { color: theme.secondaryText }]}>Resting HR</Text>
                <Text style={[styles.bioVal, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {hrMetric}
                </Text>
              </View>
            </View>

            {syncMessage ? (
              <View style={[styles.syncFeedbackBox, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}>
                <Text style={[styles.syncFeedbackText, { color: theme.text }]}>{syncMessage}</Text>
              </View>
            ) : null}

            <View style={styles.integrationBtns}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Sync health and calendar sources"
                style={[styles.syncBtn, { flex: 1, backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                onPress={handleSyncAll}
                disabled={isSyncing}
                activeOpacity={0.8}
              >
                {isSyncing ? (
                  <ActivityIndicator size="small" color={theme.primaryOlive} />
                ) : (
                  <>
                    <RefreshCw size={15} color={theme.text} strokeWidth={2} />
                    <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                      Sync now
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {onOpenConnect ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Manage connections"
                  style={[styles.syncBtn, { flex: 1, backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                  onPress={onOpenConnect}
                  activeOpacity={0.8}
                >
                  <Link2 size={15} color={theme.primaryOlive} strokeWidth={2} />
                  <Text style={[styles.syncBtnText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistSemiBold }]}>
                    Connections
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Import or manage class timetable"
              style={[styles.syncBtn, { marginTop: 10, backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
              onPress={() => setShowTimetableModal(true)}
              activeOpacity={0.8}
            >
              <CalendarDays size={16} color={theme.text} strokeWidth={2} />
              <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Import timetable
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Notification and quiet hours settings"
              style={[styles.syncBtn, { marginTop: 10, backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
              onPress={() => setShowNotificationModal(true)}
              activeOpacity={0.8}
            >
              <Bell size={16} color={theme.text} strokeWidth={2} />
              <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Notifications and quiet hours
              </Text>
            </TouchableOpacity>
          </View>

          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              About and feedback
            </Text>
            <Text style={[styles.cardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              Send notes on what felt easy, confusing, or broken.
            </Text>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Send feedback by email"
              style={[styles.syncBtn, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
              onPress={() => {
                const version = Constants.expoConfig?.version || FALLBACK_APP_VERSION;
                const url = buildFeedbackMailtoUrl(version, Platform.OS);
                Linking.openURL(url).catch(() => {
                  Alert.alert('Send feedback', `Email feedback anytime to ${FEEDBACK_EMAIL}`);
                });
              }}
              activeOpacity={0.8}
            >
              <Mail size={16} color={theme.text} strokeWidth={2} />
              <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Send feedback
              </Text>
            </TouchableOpacity>

            <View style={styles.versionRow}>
              <Text style={[styles.versionLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                App version
              </Text>
              <Text style={[styles.versionValue, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                {Constants.expoConfig?.version || FALLBACK_APP_VERSION}
              </Text>
            </View>
          </View>

          {onResetOnboarding ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Re-run setup flow"
              style={[styles.resetCard, { borderColor: theme.border }]}
              onPress={onResetOnboarding}
              activeOpacity={0.75}
            >
              <Text style={[styles.resetText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                Run initial setup again
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>

        <CadenceTabBar
          activeTab="Profile"
          onSelectTab={onNavigateTab || (() => {})}
          onPressAdd={onAddTask || (() => {})}
          onLongPressAi={onLongPressAi}
        />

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
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 0,
  },
  topHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  screenHeading: { fontSize: 32 },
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
    gap: 16,
  },
  card: { borderRadius: 22, borderWidth: 1, padding: 18 },
  userHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  accountIconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userInfoCol: { flex: 1 },
  userNameText: { fontSize: 16, marginBottom: 4 },
  badgeRow: { flexDirection: 'row' },
  userBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  userBadgeText: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.6 },
  primaryActionBtn: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionBtnText: { fontSize: 15 },
  signOutBtn: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutBtnText: { fontSize: 14 },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  cardTitle: { fontSize: 18 },
  rhythmMeta: { fontSize: 13, marginTop: 2 },
  editPill: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editPillText: { fontSize: 13 },
  rhythmErrorText: {
    fontSize: 13,
    marginBottom: 10,
  },
  rhythmList: { gap: 10 },
  windowGroupLabel: { fontSize: 12.5, marginTop: 4 },
  pairRow: { flexDirection: 'row', gap: 10 },
  cardSubtitle: { fontSize: 13, marginTop: 4, marginBottom: 14, lineHeight: 18 },
  biometricsStrip: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  bioTile: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    alignItems: 'flex-start',
    gap: 4,
  },
  bioLabel: { fontSize: 11.5 },
  bioVal: { fontSize: 15 },
  syncFeedbackBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    marginBottom: 12,
  },
  syncFeedbackText: { fontSize: 12.5, lineHeight: 17 },
  integrationBtns: { flexDirection: 'row', gap: 10 },
  syncBtn: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  syncBtnText: { fontSize: 14 },
  resetCard: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetText: { fontSize: 13.5 },
  versionRow: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  versionLabel: { fontSize: 13 },
  versionValue: { fontSize: 13.5 },
});
