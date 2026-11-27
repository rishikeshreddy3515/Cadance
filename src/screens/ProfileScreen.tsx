import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Platform,
  ActivityIndicator,
} from 'react-native';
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
import { formatTimeForDisplay } from '../utils/timePickerUtils';

interface ProfileScreenProps {
  onNavigateTab?: (tab: NavTab) => void;
  onLongPressAi?: () => void;
  onOpenAuth?: () => void;
  onOpenConnect?: () => void;
  onResetOnboarding?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onNavigateTab,
  onLongPressAi,
  onOpenAuth,
  onOpenConnect,
  onResetOnboarding,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const bottomPad = useTabBarBottomPadding();
  const { user, profile, signOut } = useAuthStore();
  const { activeRoutineAtom, setActiveRoutine } = useEnergyStore();

  const [showRhythmModal, setShowRhythmModal] = useState(false);
  const [showTimetableModal, setShowTimetableModal] = useState(false);
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [statusSummary, setStatusSummary] = useState<IntegrationStatusSummary | null>(null);

  useEffect(() => {
    syncService.getIntegrationStatus().then(setStatusSummary).catch(() => { });
  }, [user, profile]);

  const isGuest = profile?.isGuest ?? (user?.user_metadata?.isGuest ?? true);
  const userEmail = isGuest
    ? 'Guest Explorer (Local Only)'
    : user?.email || profile?.email || 'Signed In User';
  const timeZone = getDeviceTimezone();
  const phases = calculateCircadianPhases(activeRoutineAtom);

  const chronotypeLabel =
    activeRoutineAtom?.chronotype === 'EARLY_BIRD'
      ? '🌅 Morning Lark'
      : activeRoutineAtom?.chronotype === 'NIGHT_OWL'
        ? '🌙 Night Owl'
        : '☀️ Intermediate (Third Bird)';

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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topHeaderRow}>
          <Text style={[styles.screenHeading, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            Profile
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            style={[
              styles.iconBtn,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={toggleTheme}
            activeOpacity={0.8}
          >
            <Text style={{ fontSize: 16 }}>{isDark ? '🌙' : '☀️'}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
        >
          {/* User Account Card */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.userHeaderRow}>
              <View style={[styles.avatarCircle, { backgroundColor: theme.primaryOlive }]}>
                <Text style={styles.avatarText}>{userEmail.charAt(0).toUpperCase()}</Text>
              </View>

              <View style={styles.userInfoCol}>
                <Text style={[styles.userNameText, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {userEmail}
                </Text>
                <View style={styles.badgeRow}>
                  <View style={[styles.userBadge, { backgroundColor: isGuest ? '#334155' : '#14382B' }]}>
                    <Text style={[styles.userBadgeText, { color: isGuest ? '#94A3B8' : '#38E1B0' }]}>
                      {isGuest ? 'LOCAL GUEST MODE' : 'CLOUD SYNCED'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {isGuest ? (
              <TouchableOpacity
                style={[styles.primaryActionBtn, { backgroundColor: theme.primaryOlive }]}
                onPress={onOpenAuth}
                activeOpacity={0.85}
              >
                <Text style={[styles.primaryActionBtnText, { fontFamily: FONTS.urbanistBold }]}>
                  Sign In or Create Account
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.signOutBtn, { borderColor: theme.border }]}
                onPress={signOut}
                activeOpacity={0.8}
              >
                <Text style={[styles.signOutBtnText, { color: '#F87171', fontFamily: FONTS.urbanistSemiBold }]}>
                  Sign Out
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Sleeping Habits & Chronotype Card */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.cardTitleRow}>
              <View>
                <Text style={[styles.subBadge, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  PERSONAL BIORHYTHM
                </Text>
                <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Sleeping Habits & Routine
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.editPill, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                onPress={() => setShowRhythmModal(true)}
                activeOpacity={0.8}
              >
                <Text style={[styles.editPillText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  Edit ⚙️
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ gap: 10, marginBottom: 12 }}>
              <TimeField
                label="Wake time"
                value={(activeRoutineAtom?.wakeTime || '06:30').slice(0, 5)}
                onChange={(nextWake) => {
                  const bed = (activeRoutineAtom?.sleepTime || '22:30').slice(0, 5);
                  const sleepHours = computeSleepDurationHours(nextWake, bed);
                  const windDown = decimalHourToTime(timeToDecimalHour(bed) - 1.0);
                  void setActiveRoutine({
                    ...activeRoutineAtom,
                    wakeTime: nextWake,
                    wake_time: `${nextWake}:00`,
                    windDownTime: windDown,
                    wind_down_time: `${windDown}:00`,
                    targetSleepHours: sleepHours,
                    isDefault: false,
                    updatedAt: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  });
                }}
              />
              <TimeField
                label="Bedtime"
                value={(activeRoutineAtom?.sleepTime || '22:30').slice(0, 5)}
                onChange={(nextBed) => {
                  const wake = (activeRoutineAtom?.wakeTime || '06:30').slice(0, 5);
                  const sleepHours = computeSleepDurationHours(wake, nextBed);
                  const windDown = decimalHourToTime(timeToDecimalHour(nextBed) - 1.0);
                  void setActiveRoutine({
                    ...activeRoutineAtom,
                    sleepTime: nextBed,
                    sleep_time: `${nextBed}:00`,
                    windDownTime: windDown,
                    wind_down_time: `${windDown}:00`,
                    targetSleepHours: sleepHours,
                    isDefault: false,
                    updatedAt: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  });
                }}
              />
            </View>

            <View style={styles.habitsGrid}>
              <View style={[styles.habitItem, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.habitLabel, { color: theme.secondaryText }]}>Chronotype</Text>
                <Text style={[styles.habitValue, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {chronotypeLabel}
                </Text>
              </View>

              <View style={[styles.habitItem, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.habitLabel, { color: theme.secondaryText }]}>Timezone</Text>
                <Text style={[styles.habitValue, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                  {timeZone}
                </Text>
              </View>

              <View style={[styles.habitItem, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.habitLabel, { color: theme.secondaryText }]}>Peak Focus</Text>
                <Text style={[styles.habitValue, TABULAR_NUMS_STYLE, { color: '#38BDF8', fontFamily: FONTS.urbanistBold }]}>
                  {formatTimeForDisplay(phases.morningPeakFocus.start)} – {formatTimeForDisplay(phases.morningPeakFocus.end)}
                </Text>
              </View>

              <View style={[styles.habitItem, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.habitLabel, { color: theme.secondaryText }]}>Afternoon Slump</Text>
                <Text style={[styles.habitValue, TABULAR_NUMS_STYLE, { color: '#F59E0B', fontFamily: FONTS.urbanistBold }]}>
                  {formatTimeForDisplay(phases.postprandialDip.start)} – {formatTimeForDisplay(phases.postprandialDip.end)}
                </Text>
              </View>

              <View style={[styles.habitItem, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.habitLabel, { color: theme.secondaryText }]}>Second Wind</Text>
                <Text style={[styles.habitValue, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {formatTimeForDisplay(phases.afternoonPeak.start)} – {formatTimeForDisplay(phases.afternoonPeak.end)}
                </Text>
              </View>

              <View style={[styles.habitItem, { backgroundColor: theme.secondarySurface }]}>
                <Text style={[styles.habitLabel, { color: theme.secondaryText }]}>Caffeine Cutoff</Text>
                <Text style={[styles.habitValue, TABULAR_NUMS_STYLE, { color: '#EF4444', fontFamily: FONTS.urbanistBold }]}>
                  {formatTimeForDisplay((activeRoutineAtom?.caffeineCutoff || '14:00').slice(0, 5))}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.customizeHabitsBtn, { backgroundColor: theme.primaryOlive }]}
              onPress={() => setShowRhythmModal(true)}
              activeOpacity={0.85}
            >
              <Text style={[styles.customizeHabitsBtnText, { fontFamily: FONTS.urbanistBold }]}>
                Update My Sleep & Energy Parameters
              </Text>
            </TouchableOpacity>
          </View>

          {/* Device Integrations Card */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Device Integrations
            </Text>
            <Text style={[styles.cardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              Health Connect: {statusSummary?.health.available ? 'Supported' : 'Dev build required'} · Calendar:{' '}
              {statusSummary?.gcal.status === 'connected'
                ? statusSummary.gcal.calendarTitle || 'Connected'
                : statusSummary?.gcal.status === 'blocked'
                  ? 'Blocked in Settings'
                  : statusSummary?.gcal.status === 'denied'
                    ? 'Permission Denied'
                    : 'Not Connected'}
            </Text>

            {syncMessage && (
              <View style={[styles.syncFeedbackBox, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}>
                <Text style={[styles.syncFeedbackText, { color: theme.text }]}>{syncMessage}</Text>
              </View>
            )}

            <View style={styles.integrationBtns}>
              <TouchableOpacity
                style={[styles.syncBtn, { flex: 1, backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                onPress={handleSyncAll}
                disabled={isSyncing}
                activeOpacity={0.8}
              >
                {isSyncing ? (
                  <ActivityIndicator size="small" color={theme.primaryOlive} />
                ) : (
                  <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    🔄 Sync Now
                  </Text>
                )}
              </TouchableOpacity>

              {onOpenConnect && (
                <TouchableOpacity
                  style={[styles.syncBtn, { flex: 1, backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                  onPress={onOpenConnect}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.syncBtnText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistSemiBold }]}>
                    ⚙️ Connections
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={[
                styles.syncBtn,
                { marginTop: 10, backgroundColor: theme.secondarySurface, borderColor: theme.border },
              ]}
              onPress={() => setShowTimetableModal(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                📅 Import / Manage Timetable
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.syncBtn,
                { marginTop: 10, backgroundColor: theme.secondarySurface, borderColor: theme.border },
              ]}
              onPress={() => setShowNotificationModal(true)}
              activeOpacity={0.8}
            >
              <Text style={[styles.syncBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                🔔 Notification & Quiet Hours Settings
              </Text>
            </TouchableOpacity>

            {onResetOnboarding && (
              <TouchableOpacity
                style={styles.onboardingResetLink}
                onPress={onResetOnboarding}
                activeOpacity={0.7}
              >
                <Text style={[styles.onboardingResetText, { color: theme.secondaryText }]}>
                  Restart Onboarding & Rhythm Setup →
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>

        <CadenceTabBar
          activeTab="Profile"
          onSelectTab={onNavigateTab || (() => { })}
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
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 110,
    gap: 16,
  },
  card: { borderRadius: 22, borderWidth: 1, padding: 18 },
  userHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 22, fontWeight: '800', color: '#0A0B0D' },
  userInfoCol: { flex: 1 },
  userNameText: { fontSize: 16, marginBottom: 4 },
  badgeRow: { flexDirection: 'row' },
  userBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  userBadgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  primaryActionBtn: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionBtnText: { color: '#0A0B0D', fontSize: 15 },
  signOutBtn: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutBtnText: { fontSize: 14 },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  subBadge: { fontSize: 10.5, letterSpacing: 1.2, marginBottom: 2 },
  cardTitle: { fontSize: 17 },
  cardSubtitle: { fontSize: 12.5, marginTop: 2, marginBottom: 14, lineHeight: 18 },
  editPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  editPillText: { fontSize: 12 },
  habitsGrid: { gap: 8, marginBottom: 16 },
  habitItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  habitLabel: { fontSize: 13 },
  habitValue: { fontSize: 13 },
  customizeHabitsBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customizeHabitsBtnText: { color: '#0A0B0D', fontSize: 14 },
  syncFeedbackBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    marginBottom: 12,
  },
  syncFeedbackText: { fontSize: 12, lineHeight: 17 },
  integrationBtns: { flexDirection: 'row', gap: 10 },
  syncBtn: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  syncBtnText: { fontSize: 14 },
  onboardingResetLink: { marginTop: 14, alignItems: 'center' },
  onboardingResetText: { fontSize: 12.5 },
});
