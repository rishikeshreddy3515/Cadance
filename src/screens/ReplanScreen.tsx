import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { useTaskStore } from '../store/useTaskStore';
import { useEnergyStore } from '../store/useEnergyStore';
import { useAdaptiveEnergyStore } from '../store/useAdaptiveEnergyStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { aiScheduler, ReplanResult } from '../services/aiScheduler';
import { getDeviceTimezone, getLocalTimeParts } from '../utils/timezone';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { getScheduleSlipStatus } from '../utils/replanValidation';

interface ReplanScreenProps {
  onClose?: () => void;
  onApplyReplan?: () => void;
  slipReason?: string;
  overdueMinutes?: number;
}

export const ReplanScreen: React.FC<ReplanScreenProps> = ({
  onClose,
  onApplyReplan,
  slipReason,
  overdueMinutes,
}) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const { tasks, scheduleTaskToTimeline } = useTaskStore();
  const { activeRoutineAtom, dailyBiometrics, selectedEnergyBoostOptionsAtom } = useEnergyStore();
  const calendarEvents = useCalendarStore((s) => s.events);

  const [tasksSnapshot] = useState(tasks);
  const [eventsSnapshot] = useState(calendarEvents);
  const slipStatus = useMemo(
    () => getScheduleSlipStatus(tasksSnapshot, getDeviceTimezone()),
    [tasksSnapshot]
  );
  const effectiveReason = slipReason || slipStatus.reasonText;
  const effectiveOverdueMinutes =
    typeof overdueMinutes === 'number' ? overdueMinutes : slipStatus.overdueMinutes;

  const [isLoading, setIsLoading] = useState(true);
  const [isApplying, setIsApplying] = useState(false);
  const [replanData, setReplanData] = useState<ReplanResult | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const handleRetry = useCallback(() => {
    setIsLoading(true);
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadReplan = async () => {
      const timeZone = getDeviceTimezone();
      const nowParts = getLocalTimeParts(new Date(), timeZone);
      const remaining = tasksSnapshot.filter((t) => !t.isCompleted);
      const timetableToday = expandTimetableClassesForWindow(
        useTimetableStore.getState().classes,
        nowParts.dateStr,
        nowParts.dateStr,
        timeZone
      );
      const locked = [...eventsSnapshot, ...timetableToday]
        .filter((ev) => !ev.isAllDay && (ev.source === 'google_calendar' || ev.isLocked))
        .map((ev) => ({
          id: ev.id,
          title: ev.title,
          startTime: ev.startTime,
          endTime: ev.endTime,
        }));

      try {
        const result = await aiScheduler.getReplan({
          triggerReason: effectiveReason,
          overdueMinutes: effectiveOverdueMinutes,
          currentDate: nowParts.dateStr,
          nowMinutes: nowParts.minutesFromMidnight,
          timeZone,
          routine: activeRoutineAtom,
          biometrics: dailyBiometrics,
          boosts: selectedEnergyBoostOptionsAtom,
          adaptiveProfile: useAdaptiveEnergyStore.getState().profile,
          remainingSchedule: remaining.map((t) => ({
            id: t.id,
            title: t.title,
            category: t.taskCategory || t.category,
            scheduledStartTime: t.scheduledStartTime,
            scheduledEndTime: t.scheduledEndTime,
            durationMinutes: t.durationMinutes || t.estimatedDurationMinutes,
            priority: t.priority,
            isCompleted: t.isCompleted,
          })),
          lockedEvents: locked,
        });

        if (!cancelled) {
          setReplanData(result);
          setIsLoading(false);
        }
      } catch {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadReplan();
    return () => {
      cancelled = true;
    };
  }, [
    effectiveReason,
    effectiveOverdueMinutes,
    activeRoutineAtom,
    dailyBiometrics,
    selectedEnergyBoostOptionsAtom,
    tasksSnapshot,
    eventsSnapshot,
    retryNonce,
  ]);

  const handleApply = async () => {
    if (replanData && replanData.suggested_changes && replanData.suggested_changes.length > 0) {
      setIsApplying(true);
      const timeZone = getDeviceTimezone();
      const today = getLocalTimeParts(new Date(), timeZone).dateStr;
      const storeSnapshot = useTaskStore.getState();
      const prevTasksSnapshot: typeof tasks = [];
      const prevEventIds = new Set<string>();
      const prevEventsSnapshot: typeof calendarEvents = [];

      for (const change of replanData.suggested_changes) {
        const target = storeSnapshot.tasks.find(
          (t) =>
            (change.taskId && t.id === change.taskId) ||
            t.title.toLowerCase().includes(change.title.toLowerCase())
        );
        if (target && change.newStartTime) {
          prevTasksSnapshot.push({ ...target });
          const calId = target.scheduledEventId || `event-task-${target.id}`;
          if (!prevEventIds.has(calId)) {
            const ev = useCalendarStore.getState().events.find((e) => e.id === calId);
            if (ev) prevEventsSnapshot.push({ ...ev });
            prevEventIds.add(calId);
          }
        }
      }

      try {
        for (const change of replanData.suggested_changes) {
          const target = tasks.find(
            (t) =>
              (change.taskId && t.id === change.taskId) ||
              t.title.toLowerCase().includes(change.title.toLowerCase())
          );
          if (target && change.newStartTime) {
            await scheduleTaskToTimeline(target.id, today, change.newStartTime.slice(0, 5), true);
          }
        }
        if (prevTasksSnapshot.length > 0) {
          useTaskStore
            .getState()
            .recordMoveUndo(prevTasksSnapshot, prevEventsSnapshot, 'Schedule updated');
        }
      } finally {
        setIsApplying(false);
      }
    }
    onApplyReplan?.();
    onClose?.();
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Header */}
        <View style={styles.topNavRow}>
          <TouchableOpacity
            style={[
              styles.navCircleBtn,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <Text style={[styles.backArrow, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              ←
            </Text>
          </TouchableOpacity>

          <Text style={[styles.navTitle, { color: theme.text, fontFamily: FONTS.urbanistRegular }]}>
            Reschedule my day
          </Text>

          <View style={styles.navCirclePlaceholder} />
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Alert Banner */}
          <View
            style={[
              styles.alertBanner,
              {
                backgroundColor: slipStatus.isBehind ? theme.tints.peachTint.bg : theme.primarySurface,
                borderColor: slipStatus.isBehind ? theme.indicators.caffeineCutoff : theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.alertDot,
                { backgroundColor: slipStatus.isBehind ? theme.indicators.caffeineCutoff : theme.accent },
              ]}
            />
            <View style={styles.alertContent}>
              <Text
                style={[
                  styles.alertLabel,
                  {
                    color: slipStatus.isBehind ? theme.tints.peachTint.text : theme.secondaryText,
                    fontFamily: FONTS.urbanistRegular,
                  },
                ]}
              >
                {slipStatus.isBehind ? 'Ready to reschedule' : 'Schedule preview'} ·{' '}
                {replanData?.source === 'ai'
                  ? 'Cadence AI'
                  : replanData?.isOffline
                    ? 'Offline schedule'
                    : 'Suggested time'}
              </Text>
              <Text
                style={[
                  styles.alertTitle,
                  {
                    color: theme.text,
                    fontFamily: FONTS.urbanistSemiBold,
                  },
                ]}
              >
                {replanData?.headline || effectiveReason}
              </Text>
            </View>
          </View>

          {!isLoading && replanData?.fallbackNotice ? (
            <View
              style={[
                styles.fallbackCard,
                { backgroundColor: theme.secondarySurface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.fallbackText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                {replanData.fallbackNotice}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Retry AI schedule suggestion"
                style={[styles.retryPill, { borderColor: theme.accent }]}
                onPress={handleRetry}
              >
                <Text style={[styles.retryPillText, { color: theme.accent, fontFamily: FONTS.urbanistBold }]}>
                  Retry
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
              Suggested changes (nothing changes until you tap Apply)
            </Text>
          </View>

          {isLoading && (
            <View style={styles.skeletonList} accessibilityLabel="Loading schedule suggestions">
              {[0, 1, 2].map((idx) => (
                <View
                  key={idx}
                  style={[
                    styles.diffCard,
                    { backgroundColor: theme.primarySurface, borderColor: theme.border },
                  ]}
                >
                  <View
                    style={[
                      styles.skeletonBar,
                      { width: idx === 1 ? '62%' : '76%', backgroundColor: theme.secondarySurface },
                    ]}
                  />
                  <View
                    style={[
                      styles.skeletonBar,
                      { width: '44%', height: 20, marginTop: 10, backgroundColor: theme.secondarySurface },
                    ]}
                  />
                  <View
                    style={[
                      styles.skeletonBar,
                      { width: '88%', marginTop: 8, backgroundColor: theme.secondarySurface },
                    ]}
                  />
                </View>
              ))}
            </View>
          )}

          {!isLoading && (!replanData?.suggested_changes || replanData.suggested_changes.length === 0) && (
            <View style={[styles.emptyCard, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
              <Text style={[styles.emptyTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Schedule looks clear
              </Text>
              <Text style={[styles.emptySub, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                You have no remaining active tasks that need rebalancing right now.
              </Text>
            </View>
          )}

          {!isLoading &&
            replanData?.suggested_changes?.map((change, index) => {
              const dotColor =
                change.indicator === 'peak' || change.indicator === 'secondWind'
                  ? theme.indicators.peak
                  : change.indicator === 'slump'
                    ? theme.indicators.slump
                    : change.indicator === 'meal'
                      ? theme.indicators.meal
                      : theme.indicators.caffeineCutoff;

              return (
                <View
                  key={`${change.taskId || change.title}-${index}`}
                  style={[
                    styles.diffCard,
                    { backgroundColor: theme.primarySurface, borderColor: theme.border },
                  ]}
                >
                  <View style={styles.diffCardHeader}>
                    <View style={[styles.diffDot, { backgroundColor: dotColor }]} />
                    <Text style={[styles.diffTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                      {change.title}
                    </Text>
                  </View>

                  <View style={styles.timeDiffRow}>
                    <Text style={[styles.timeOld, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                      {change.originalStartTime}
                    </Text>
                    <Text style={[styles.arrowSym, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                      →
                    </Text>
                    <Text style={[styles.timeNew, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                      {change.newStartTime}
                    </Text>
                  </View>

                  <Text style={[styles.diffReason, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                    {change.reason}
                  </Text>
                </View>
              );
            })}
        </ScrollView>

        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: theme.background,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          {replanData?.suggested_changes && replanData.suggested_changes.length > 0 && (
            <TouchableOpacity
              style={[styles.applyBtn, { backgroundColor: theme.accent }]}
              onPress={handleApply}
              disabled={isApplying || isLoading}
              activeOpacity={0.88}
            >
              {isApplying ? (
                <ActivityIndicator size="small" color={theme.onAccent} />
              ) : (
                <Text style={[styles.applyBtnText, { color: theme.onAccent, fontFamily: FONTS.urbanistBold }]}>
                  Apply
                </Text>
              )}
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[
              styles.keepBtn,
              { backgroundColor: theme.secondarySurface, borderColor: theme.border },
            ]}
            onPress={onClose}
            activeOpacity={0.8}
          >
            <Text style={[styles.keepBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Keep my schedule
            </Text>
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
  topNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  navCircleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: { fontSize: 20 },
  navTitle: { fontSize: 18 },
  navCirclePlaceholder: { width: 44 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
  },
  fallbackCard: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  fallbackText: { flex: 1, fontSize: 13, lineHeight: 18 },
  retryPill: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  retryPillText: { fontSize: 13 },
  skeletonList: { gap: 10 },
  skeletonBar: { height: 14, borderRadius: 7 },
  alertBanner: {
    borderRadius: 24,
    borderWidth: 1.5,
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  alertDot: { width: 14, height: 14, borderRadius: 7 },
  alertContent: { flex: 1 },
  alertLabel: { fontSize: 13, marginBottom: 2 },
  alertTitle: { fontSize: 17 },
  sectionHeader: { marginBottom: 12 },
  sectionTitle: { fontSize: 13 },
  loadingContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 240,
    lineHeight: 20,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
  },
  emptyTitle: { fontSize: 16, marginBottom: 4 },
  emptySub: { fontSize: 13 },
  diffCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 12,
  },
  diffCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  diffDot: { width: 12, height: 12, borderRadius: 6 },
  diffTitle: { fontSize: 16 },
  timeDiffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginLeft: 22,
    marginBottom: 4,
  },
  timeOld: { fontSize: 20, opacity: 0.5 },
  arrowSym: { fontSize: 16 },
  timeNew: { fontSize: 20 },
  diffReason: { fontSize: 13, marginLeft: 22 },
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 10,
  },
  applyBtn: {
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  applyBtnText: { fontSize: 16, color: '#0A0B0D' },
  keepBtn: {
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepBtnText: { fontSize: 16 },
});
