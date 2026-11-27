import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Alert,
  Platform,
  AppState,
} from 'react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { Canvas, Circle, RadialGradient, vec } from '@shopify/react-native-skia';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { ACTIVITY_COLORS, CadenceActivity } from '../theme/colors';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { TickGauge } from '../components/common/TickGauge';
import { RhythmRuler } from '../components/common/RhythmRuler';
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import { useEnergyStore } from '../store/useEnergyStore';
import { useTaskStore } from '../store/useTaskStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { useFocusStore } from '../store/useFocusStore';
import { syncService, IntegrationStatusSummary } from '../services/syncService';
import { classifyEventCategory } from '../utils/deviceCalendarMapper';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { getEnergyForecastSummary } from '../engine/circadianEngine';
import { getDeviceTimezone, getLocalTimeParts, utcIsoToLocalParts } from '../utils/timezone';
import { TaskDetailModal } from '../components/tasks/TaskDetailModal';
import type { Task } from '../types/task';

interface TodayScreenProps {
  onNavigateTab?: (tab: NavTab) => void;
  onOpenEnergyCurve?: () => void;
  onOpenConnect?: () => void;
  onAddTask?: () => void;
  onEditTask?: (task: Task) => void;
  onReplan?: (reason?: string) => void;
  onViewTasks?: () => void;
  onResetOnboarding?: () => void;
  onLongPressAi?: () => void;
}

interface UpNextItem {
  id: string;
  taskId?: string;
  timetableClassId?: string;
  occurrenceDate?: string;
  title: string;
  category: CadenceActivity;
  time: string;
  subtitle: string;
}

export const TodayScreen: React.FC<TodayScreenProps> = ({
  onNavigateTab,
  onOpenEnergyCurve,
  onOpenConnect,
  onAddTask,
  onEditTask,
  onReplan,
  onViewTasks,
  onResetOnboarding,
  onLongPressAi,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const tabBarBottomPadding = useTabBarBottomPadding();
  const { dailyBiometrics, activeRoutineAtom, selectedEnergyBoostOptionsAtom, currentEnergyScoreSelector } = useEnergyStore();
  const { tasks, fetchTasks, overdueTasksCountSelector, scheduleTaskToTimeline } = useTaskStore();
  const [viewingTaskId, setViewingTaskId] = useState<string | null>(null);
  const viewingTask = viewingTaskId ? tasks.find((t) => t.id === viewingTaskId) || null : null;
  const { events } = useCalendarStore();
  const timetableClasses = useTimetableStore((s) => s.classes);
  const activeFocusSession = useFocusStore((s) => s.activeSession);
  const focusStats = useFocusStore((s) => s.stats);
  const openFocusModal = useFocusStore((s) => s.openModal);
  const startFocus = useFocusStore((s) => s.startFocus);

  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatusSummary | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const timeZone = getDeviceTimezone();

  useEffect(() => {
    fetchTasks().catch(() => { });
    syncService.getIntegrationStatus().then(setIntegrationStatus).catch(() => { });
    const interval = setInterval(() => setNowTick(Date.now()), 30_000);
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNowTick(Date.now());
    });
    return () => {
      clearInterval(interval);
      appSub.remove();
    };
  }, [fetchTasks]);

  const dateFormatted = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone,
    }).format(new Date(nowTick));
  }, [timeZone, nowTick]);

  const currentHour = useMemo(
    () => getLocalTimeParts(new Date(nowTick), timeZone).decimalHour,
    [nowTick, timeZone]
  );

  const energyInfo = currentEnergyScoreSelector();
  const isMeasuredBiometrics = dailyBiometrics?.source === 'measured';
  const heroPercentage =
    isMeasuredBiometrics && typeof dailyBiometrics.readinessScore === 'number'
      ? dailyBiometrics.readinessScore
      : energyInfo.score;

  const energyForecastText = useMemo(
    () =>
      getEnergyForecastSummary(
        currentHour,
        activeRoutineAtom,
        selectedEnergyBoostOptionsAtom,
        dailyBiometrics
      ),
    [currentHour, activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics]
  );

  // Live Up Next items converted cleanly into user's local timezone
  const upNextItems = useMemo(() => {
    const todayStr = getLocalTimeParts(new Date(), timeZone).dateStr;
    const items: UpNextItem[] = [];

    tasks
      .filter((t) => !t.isCompleted && t.scheduledStartTime)
      .forEach((t) => {
        const localParts = utcIsoToLocalParts(t.scheduledStartTime, timeZone);
        if (!localParts || localParts.dateStr !== todayStr) return;

        const cat = t.taskCategory || t.category || 'deep_work';
        const spec = ACTIVITY_COLORS[cat] || ACTIVITY_COLORS.deep_work;
        items.push({
          id: `task-${t.id}`,
          title: t.title,
          category: cat,
          time: localParts.hhmm,
          subtitle: `${spec.label} · ${t.isInPeakWindow ? 'peak' : 'scheduled'}`,
        });
      });

    const todayClasses = expandTimetableClassesForWindow(
      timetableClasses,
      todayStr,
      todayStr,
      timeZone
    );

    [...events, ...todayClasses].forEach((ev) => {
      if (ev.isAllDay || ev.id.startsWith('event-task-')) return;
      const localParts = utcIsoToLocalParts(ev.startTime, timeZone);
      if (!localParts || localParts.dateStr !== todayStr) return;

      const isTimetable = ev.id.startsWith('tt-');
      const cat = ev.category || classifyEventCategory(ev.title, ev.description);
      const spec = ACTIVITY_COLORS[cat] || ACTIVITY_COLORS.deep_work;
      items.push({
        id: isTimetable ? ev.id : `ev-${ev.id}`,
        timetableClassId: isTimetable ? ev.metadata?.timetableClassId : undefined,
        occurrenceDate: isTimetable ? ev.metadata?.occurrenceDate : undefined,
        title: ev.title,
        category: cat,
        time: localParts.hhmm,
        subtitle: isTimetable
          ? `Class · locked${ev.location ? ` · ${ev.location}` : ''}`
          : `${spec.label} · calendar`,
      });
    });

    return items.sort((a, b) => a.time.localeCompare(b.time)).slice(0, 6);
  }, [tasks, events, timetableClasses, timeZone]);

  // Honest deep work remaining duration
  const deepWorkLeftText = useMemo(() => {
    const deepMinutes = tasks
      .filter((t) => !t.isCompleted && (t.taskCategory || t.category) === 'deep_work')
      .reduce((acc, t) => acc + (t.durationMinutes || t.estimatedDurationMinutes || 30), 0);

    if (deepMinutes <= 0) return 'No deep work scheduled';
    const h = Math.floor(deepMinutes / 60);
    const m = deepMinutes % 60;
    return `${h > 0 ? `${h}h ` : ''}${m > 0 ? `${m}m ` : ''}deep work left`;
  }, [tasks]);

  const overdueCount = overdueTasksCountSelector();

  const healthConnected = Boolean(
    integrationStatus?.health.enabled && integrationStatus?.health.available
  );
  const gcalConnected = integrationStatus?.gcal.status === 'connected';

  const handleBellPress = () => {
    const totalPending = tasks.filter((t) => !t.isCompleted).length;
    if (overdueCount > 0) {
      Alert.alert(
        'Schedule Attention Needed',
        `You have ${overdueCount} overdue task${overdueCount > 1 ? 's' : ''}. Would you like Cadence to replan your day around your current energy curve?`,
        [
          { text: 'Dismiss', style: 'cancel' },
          {
            text: 'Replan Schedule',
            onPress: () => onReplan?.(`${overdueCount} overdue task${overdueCount > 1 ? 's' : ''} need rebalancing`),
          },
        ]
      );
      return;
    }

    Alert.alert(
      'All Caught Up',
      totalPending > 0
        ? `You have ${totalPending} active task${totalPending > 1 ? 's' : ''} aligned with today’s circadian curve.`
        : 'No pending reminders right now. Tap "+ Add task" to schedule your focus block.'
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      {/* Soft Radial Ambient Glow */}
      <View style={styles.glowContainer} pointerEvents="none">
        <Canvas style={styles.glowCanvas}>
          <Circle cx={120} cy={120} r={120}>
            <RadialGradient
              c={vec(120, 120)}
              r={120}
              colors={[
                isDark ? 'rgba(104, 231, 142, 0.22)' : 'rgba(91, 138, 60, 0.15)',
                'transparent',
              ]}
            />
          </Circle>
        </Canvas>
      </View>

      <SafeAreaView style={styles.safeArea}>
        {/* Top Bar: Connected Pills (H, G) + Theme Switcher + Bell */}
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.sourcePillGroup}
            onPress={onOpenConnect}
            activeOpacity={0.8}
          >
            <View
              style={[
                styles.sourceCircle,
                {
                  backgroundColor: healthConnected
                    ? isDark
                      ? '#2A3B29'
                      : '#DDEAE9'
                    : theme.primarySurface,
                  borderColor: healthConnected ? theme.primaryOlive : theme.border,
                  zIndex: 2,
                },
              ]}
            >
              <Text
                style={[
                  styles.sourceCircleText,
                  {
                    color: healthConnected ? theme.primaryOlive : theme.secondaryText,
                    fontFamily: FONTS.urbanistBold,
                  },
                ]}
              >
                H
              </Text>
            </View>
            <View
              style={[
                styles.sourceCircle,
                {
                  backgroundColor: gcalConnected
                    ? isDark
                      ? '#2A3B29'
                      : '#DDEAE9'
                    : theme.primarySurface,
                  borderColor: gcalConnected ? theme.primaryOlive : theme.border,
                  marginLeft: -8,
                  zIndex: 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.sourceCircleText,
                  {
                    color: gcalConnected ? theme.primaryOlive : theme.secondaryText,
                    fontFamily: FONTS.urbanistBold,
                  },
                ]}
              >
                G
              </Text>
            </View>
          </TouchableOpacity>

          <View style={styles.topRightActions}>
            <TouchableOpacity
              style={[
                styles.themeToggleBtn,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={toggleTheme}
              activeOpacity={0.8}
            >
              <Text style={[styles.themeToggleText, { color: theme.text }]}>
                {isDark ? '🌙' : '☀️'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.bellButton,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={handleBellPress}
              activeOpacity={0.8}
            >
              <Text style={{ fontSize: 18 }}>🔔</Text>
              {overdueCount > 0 && (
                <View
                  style={[
                    styles.bellBadge,
                    { backgroundColor: theme.indicators.badgeRed },
                  ]}
                >
                  <Text style={styles.bellBadgeText}>{overdueCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarBottomPadding }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Screen Title & Live Date */}
          <View style={styles.headerBlock}>
            <Text style={[styles.screenTitle, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
              Today
            </Text>
            <Text style={[styles.dateSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
              {dateFormatted}
            </Text>
          </View>

          {/* Energy / Readiness Hero Card */}
          <TouchableOpacity
            style={[
              styles.heroCard,
              {
                backgroundColor: theme.tints.oliveTint.bg,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.08)',
              },
            ]}
            onPress={() => onNavigateTab?.('Energy')}
            activeOpacity={0.88}
          >
            <View style={styles.heroCardLeft}>
              <View>
                <Text style={[styles.heroCardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  {isMeasuredBiometrics ? 'Readiness' : 'Energy forecast'}
                </Text>
                <Text style={[styles.heroCardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  {energyForecastText} · {isMeasuredBiometrics ? 'Measured' : 'Routine model'}
                </Text>
              </View>

              <Text style={[styles.readinessMetric, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                {heroPercentage}%
              </Text>
            </View>

            <View style={styles.heroCardRight}>
              <TickGauge percentage={heroPercentage} size={84} needleColor={theme.primaryOlive} />
            </View>
          </TouchableOpacity>

          {/* Action Pills Row */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[
                styles.actionPill,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={onViewTasks}
              activeOpacity={0.8}
            >
              <Text style={[styles.actionPillText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                View tasks
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.actionPill,
                { backgroundColor: theme.primaryOlive, borderColor: theme.primaryOlive },
              ]}
              onPress={onAddTask}
              activeOpacity={0.8}
            >
              <Text style={[styles.actionPillTextPrimary, { fontFamily: FONTS.urbanistBold }]}>
                + Add task
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.actionPill,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={() => onReplan?.()}
              activeOpacity={0.8}
            >
              <Text style={[styles.actionPillText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Replan
              </Text>
            </TouchableOpacity>
          </View>

          {/* Active Focus Resume Card or Subtle Focus Launch */}
          {activeFocusSession ? (
            <TouchableOpacity
              style={[
                styles.emptyUpNextCard,
                {
                  marginBottom: 16,
                  backgroundColor: theme.primarySurface,
                  borderColor: theme.primaryOlive,
                },
              ]}
              onPress={openFocusModal}
              activeOpacity={0.85}
            >
              <Text style={[styles.emptyUpNextTitle, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                ⏱ Focus {activeFocusSession.status === 'paused' ? 'Paused' : 'Running'}: {activeFocusSession.taskTitle}
              </Text>
              <Text style={[styles.emptyUpNextSub, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                Tap to return to timer
              </Text>
            </TouchableOpacity>
          ) : null}

          {/* Up Next Section */}
          <View style={styles.sectionBlock}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Text style={[styles.sectionTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold, marginBottom: 0 }]}>
                Up next
              </Text>
              <TouchableOpacity
                onPress={() => {
                  const firstPending = tasks.find((t) => !t.isCompleted) || null;
                  void startFocus(firstPending, firstPending ? undefined : 25);
                }}
              >
                <Text style={{ color: theme.primaryOlive, fontSize: 13, fontFamily: FONTS.urbanistSemiBold }}>
                  ▶ Focus{focusStats.todayFocusedMinutes > 0 ? ` (${focusStats.todayFocusedMinutes}m today)` : ''}
                </Text>
              </TouchableOpacity>
            </View>

            {upNextItems.length === 0 ? (
              <TouchableOpacity
                style={[
                  styles.emptyUpNextCard,
                  { backgroundColor: theme.primarySurface, borderColor: theme.border },
                ]}
                onPress={onAddTask}
                activeOpacity={0.8}
              >
                <Text style={[styles.emptyUpNextTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Nothing scheduled for today yet
                </Text>
                <Text style={[styles.emptyUpNextSub, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  Tap to add a task aligned with your peak focus window →
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.eventsList}>
                {upNextItems.map((item) => {
                  const spec = ACTIVITY_COLORS[item.category] || ACTIVITY_COLORS.deep_work;
                  const dotColor = isDark ? spec.dark : spec.light;
                  const linkedTaskId = item.id.startsWith('task-') ? item.id.slice(5) : null;
                  const canTap = Boolean(linkedTaskId || item.timetableClassId);

                  return (
                    <TouchableOpacity
                      key={item.id}
                      disabled={!canTap}
                      onPress={() => {
                        if (linkedTaskId) {
                          setViewingTaskId(linkedTaskId);
                        } else if (item.timetableClassId && item.occurrenceDate) {
                          Alert.alert(
                            item.title,
                            `Locked weekly class (${item.time}). Skip only today's occurrence (${item.occurrenceDate})?`,
                            [
                              { text: 'Keep Class', style: 'cancel' },
                              {
                                text: 'Skip Today',
                                style: 'destructive',
                                onPress: () => {
                                  void useTimetableStore
                                    .getState()
                                    .skipOccurrenceDate(item.timetableClassId!, item.occurrenceDate!);
                                },
                              },
                            ]
                          );
                        }
                      }}
                      onLongPress={() => {
                        if (linkedTaskId) {
                          const target = tasks.find((t) => t.id === linkedTaskId);
                          if (target) onEditTask?.(target);
                        }
                      }}
                      activeOpacity={canTap ? 0.8 : 1}
                      style={[
                        styles.eventCard,
                        { backgroundColor: theme.primarySurface, borderColor: theme.border },
                      ]}
                    >
                      <View style={styles.eventCardLeft}>
                        <Text style={[styles.eventTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                          {item.title}
                        </Text>
                        <View style={styles.eventCategoryRow}>
                          <View style={[styles.categoryDot, { backgroundColor: dotColor }]} />
                          <Text
                            style={[
                              styles.eventCategoryText,
                              { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium },
                            ]}
                          >
                            {item.subtitle}
                          </Text>
                        </View>
                      </View>

                      <Text style={[styles.eventTimeText, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                        {item.time}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* Today's Rhythm Card */}
          <TouchableOpacity
            style={[
              styles.rhythmCard,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={() => (onOpenEnergyCurve ? onOpenEnergyCurve() : onNavigateTab?.('Energy'))}
            activeOpacity={0.88}
          >
            <View style={styles.rhythmHeader}>
              <Text style={[styles.rhythmTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                {deepWorkLeftText}
              </Text>
              <Text style={[styles.rhythmTag, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                Today&apos;s rhythm →
              </Text>
            </View>

            <RhythmRuler currentHour={currentHour} />
          </TouchableOpacity>

          {onResetOnboarding && (
            <TouchableOpacity
              style={styles.resetBtn}
              onPress={onResetOnboarding}
              activeOpacity={0.7}
            >
              <Text style={[styles.resetBtnText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                ← Adjust Onboarding & Routine
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        <CadenceTabBar
          activeTab="Today"
          onSelectTab={(tab) => onNavigateTab?.(tab)}
          onLongPressAi={onLongPressAi}
        />

        <TaskDetailModal
          task={viewingTask}
          visible={Boolean(viewingTask)}
          onClose={() => setViewingTaskId(null)}
          onReschedule={(task) => {
            void scheduleTaskToTimeline(task.id);
            setViewingTaskId(null);
          }}
          onEdit={(task) => onEditTask?.(task)}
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
  glowContainer: {
    position: 'absolute',
    top: 140,
    right: 20,
    width: 240,
    height: 240,
  },
  glowCanvas: { width: 240, height: 240 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 6,
  },
  sourcePillGroup: { flexDirection: 'row', alignItems: 'center' },
  sourceCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sourceCircleText: { fontSize: 12 },
  topRightActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  themeToggleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  themeToggleText: { fontSize: 14 },
  bellButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadgeText: { fontSize: 9, color: '#FFFFFF', fontWeight: '700' },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 110,
  },
  headerBlock: { marginBottom: 18 },
  screenTitle: { fontSize: 32, letterSpacing: -0.5 },
  dateSubtitle: { fontSize: 14, marginTop: 2 },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  heroCardLeft: { justifyContent: 'space-between', height: 80 },
  heroCardTitle: { fontSize: 17 },
  heroCardSubtitle: { fontSize: 12, marginTop: 1 },
  readinessMetric: { fontSize: 32, lineHeight: 36 },
  heroCardRight: { width: 90, alignItems: 'center', justifyContent: 'center' },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  actionPill: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionPillText: { fontSize: 14 },
  actionPillTextPrimary: { fontSize: 14, color: '#0A0B0D' },
  sectionBlock: { marginBottom: 20 },
  sectionTitle: { fontSize: 17, marginBottom: 12 },
  eventsList: { gap: 10 },
  emptyUpNextCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
  },
  emptyUpNextTitle: { fontSize: 15, marginBottom: 4 },
  emptyUpNextSub: { fontSize: 12.5 },
  eventCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eventCardLeft: { flex: 1 },
  eventTitle: { fontSize: 15, marginBottom: 3 },
  eventCategoryRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  categoryDot: { width: 6, height: 6, borderRadius: 3 },
  eventCategoryText: { fontSize: 12 },
  eventTimeText: { fontSize: 18, marginLeft: 10 },
  rhythmCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
    marginBottom: 24,
  },
  rhythmHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  rhythmTitle: { fontSize: 15 },
  rhythmTag: { fontSize: 12 },
  resetBtn: {
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  resetBtnText: { fontSize: 13 },
});
