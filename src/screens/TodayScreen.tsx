import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ArrowRightLeft,
  Bell,
  Check,
  HelpCircle,
  Moon,
  Pause,
  Play,
  RefreshCw,
  Sun,
} from 'lucide-react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { EnergyWhySheet } from '../components/energy/EnergyWhySheet';
import type { NavTab } from '../navigation/CadenceTabBar';
import { CircadianWave } from '../components/energy/CircadianWave';
import { PillButton } from '../components/ui/PillButton';
import { Chip } from '../components/ui/Chip';
import { useTheme } from '../theme/useTheme';
import { ACTIVITY_COLORS, CadenceActivity, phaseMoodFor } from '../theme/colors';
import { PHASE_GLOW_OPACITY } from '../theme/tokens';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { useEnergyStore } from '../store/useEnergyStore';
import { useAdaptiveEnergyStore } from '../store/useAdaptiveEnergyStore';
import { useTaskStore } from '../store/useTaskStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { useFocusStore } from '../store/useFocusStore';
import { energy, getEnergyForecastSummary } from '../engine/circadianEngine';
import { getDeviceTimezone, getLocalTimeParts } from '../utils/timezone';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { computeFocusRemainingMs, formatDurationMMSS } from '../utils/focusSessionMath';
import { formatTimeForDisplay } from '../utils/timePickerUtils';
import { storage, STORAGE_KEYS } from '../utils/storage';
import {
  buildTodayAgenda,
  buildTodayHeadline,
  formatTimeUntilStart,
  getCategoryPlainLabel,
  getPlainEnergyWhySentence,
  getTimeGreeting,
} from '../utils/todaySummary';
import type { Task } from '../types/task';

const FIRST_RUN_TIPS = [
  '1. Add tasks with the + button',
  '2. Cadence suggests the best time for each task',
  '3. Tap Start when it is time to begin',
];

interface TodayScreenProps {
  onNavigateTab?: (tab: NavTab) => void;
  onAddTask?: () => void;
  onEditTask?: (task: Task) => void;
  onReplan?: (reason?: string) => void;
  onOpenNotifications?: () => void;
  onLongPressAi?: () => void;
}

export const TodayScreen: React.FC<TodayScreenProps> = ({
  onAddTask,
  onEditTask,
  onReplan,
  onOpenNotifications,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const tabBarBottomPadding = useTabBarBottomPadding();
  const { dailyBiometrics, activeRoutineAtom, selectedEnergyBoostOptionsAtom } = useEnergyStore();
  const adaptiveProfile = useAdaptiveEnergyStore((s) => s.profile);
  const {
    tasks,
    fetchTasks,
    overdueTasksCountSelector,
    isLoading: tasksLoading,
    lastError: tasksError,
  } = useTaskStore();
  const { events } = useCalendarStore();
  const timetableClasses = useTimetableStore((s) => s.classes);
  const activeFocusSession = useFocusStore((s) => s.activeSession);
  const startFocus = useFocusStore((s) => s.startFocus);
  const pauseFocus = useFocusStore((s) => s.pauseFocus);
  const resumeFocus = useFocusStore((s) => s.resumeFocus);
  const finishFocus = useFocusStore((s) => s.finishFocus);
  const openFocusModal = useFocusStore((s) => s.openModal);

  const [nowTick, setNowTick] = useState(() => Date.now());
  const [whySheetVisible, setWhySheetVisible] = useState(false);
  const [firstRunTipIndex, setFirstRunTipIndex] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const timeZone = getDeviceTimezone();
  const isTimerRunning = activeFocusSession?.status === 'running';

  useEffect(() => {
    fetchTasks().catch(() => {});
  }, [fetchTasks]);

  useEffect(() => {
    let active = true;
    storage
      .get<boolean>(STORAGE_KEYS.hasSeenFirstRunGuide)
      .then((seen) => {
        if (active && seen !== true) {
          setFirstRunTipIndex(0);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const dismissFirstRunGuide = () => {
    setFirstRunTipIndex(null);
    void storage.set(STORAGE_KEYS.hasSeenFirstRunGuide, true);
  };

  const advanceFirstRunGuide = () => {
    if (firstRunTipIndex !== null && firstRunTipIndex < FIRST_RUN_TIPS.length - 1) {
      setFirstRunTipIndex(firstRunTipIndex + 1);
    } else {
      dismissFirstRunGuide();
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchTasks();
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const tickIntervalMs = isTimerRunning ? 1000 : 30_000;
    const interval = setInterval(() => setNowTick(Date.now()), tickIntervalMs);
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNowTick(Date.now());
    });
    return () => {
      clearInterval(interval);
      appSub.remove();
    };
  }, [isTimerRunning]);

  const nowParts = useMemo(
    () => getLocalTimeParts(new Date(nowTick), timeZone),
    [nowTick, timeZone]
  );

  const greeting = useMemo(
    () => getTimeGreeting(nowParts.decimalHour),
    [nowParts.decimalHour]
  );

  const dateFormatted = useMemo(() => {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone,
    }).format(new Date(nowTick));
  }, [timeZone, nowTick]);

  const energyForecastText = useMemo(
    () =>
      getEnergyForecastSummary(
        nowParts.decimalHour,
        activeRoutineAtom,
        selectedEnergyBoostOptionsAtom,
        dailyBiometrics
      ),
    [nowParts.decimalHour, activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics]
  );

  const whyExplanation = useMemo(
    () =>
      getPlainEnergyWhySentence(
        nowParts.decimalHour,
        activeRoutineAtom,
        selectedEnergyBoostOptionsAtom,
        dailyBiometrics
      ),
    [nowParts.decimalHour, activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics]
  );

  const todayEvents = useMemo(() => {
    const todayClasses = expandTimetableClassesForWindow(
      timetableClasses,
      nowParts.dateStr,
      nowParts.dateStr,
      timeZone
    );
    return [...events, ...todayClasses];
  }, [events, timetableClasses, nowParts.dateStr, timeZone]);

  const agenda = useMemo(
    () =>
      buildTodayAgenda({
        tasks,
        events: todayEvents,
        todayStr: nowParts.dateStr,
        timeZone,
        activeFocusTaskId: activeFocusSession?.taskId,
      }),
    [tasks, todayEvents, nowParts.dateStr, timeZone, activeFocusSession?.taskId]
  );

  const unscheduledActiveTasks = useMemo(
    () => tasks.filter((t) => !t.isCompleted && !(t.scheduledStartTime || t.scheduled_start)),
    [tasks]
  );

  const fallbackUnscheduledTask =
    !agenda.upNextTask && unscheduledActiveTasks.length > 0 ? unscheduledActiveTasks[0] : null;

  const hasAnyActiveTask = tasks.some((t) => !t.isCompleted);
  const overdueCount = overdueTasksCountSelector();

  const renderCategoryColor = (category: string) => {
    const spec = ACTIVITY_COLORS[category as CadenceActivity] || ACTIVITY_COLORS.deep_work;
    return isDark ? spec.dark : spec.light;
  };

  const phaseMood = useMemo(
    () =>
      phaseMoodFor(
        energy(nowParts.decimalHour, activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics)
          .phaseKey
      ),
    [nowParts.decimalHour, activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics]
  );

  const remainingTaskCount =
    (agenda.upNextTask ? 1 : 0) +
    agenda.laterToday.filter((item) => item.kind === 'task').length +
    agenda.unscheduledTodayCount;

  const headline = useMemo(
    () =>
      buildTodayHeadline({
        remainingTaskCount,
        hour: nowParts.decimalHour,
        routine: activeRoutineAtom,
        boosts: selectedEnergyBoostOptionsAtom,
        biometrics: dailyBiometrics,
      }),
    [remainingTaskCount, nowParts.decimalHour, activeRoutineAtom, selectedEnergyBoostOptionsAtom, dailyBiometrics]
  );

  const cardStyle = { backgroundColor: theme.cardGlassBg, borderColor: theme.cardGlassBorder };

  const renderSectionTitle = (light: string, bold: string) => (
    <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
      {light} <Text style={{ fontFamily: FONTS.urbanistBold }}>{bold}</Text>
    </Text>
  );

  const renderTaskHero = (params: {
    title: string;
    category: string;
    categoryLabel: string;
    when: string;
    meta: string;
    onEdit: () => void;
    onStart: () => void;
    onMove: () => void;
  }) => (
    <View style={[styles.heroCard, cardStyle]}>
      <View style={styles.heroTopRow}>
        <View style={styles.tagRow}>
          <Chip label={params.categoryLabel} tone="peach" dotColor={renderCategoryColor(params.category)} />
        </View>
        <Text style={[styles.countdownText, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
          {params.when}
        </Text>
      </View>

      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Edit ${params.title}`} onPress={params.onEdit} activeOpacity={0.75}>
        <Text style={[styles.heroTaskTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]} numberOfLines={3}>
          {params.title}
        </Text>
        <Text style={[styles.heroMeta, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
          {params.meta}
        </Text>
      </TouchableOpacity>

      <View style={styles.heroButtonsRow}>
        <PillButton label="Start" icon={Play} grow accessibilityLabel={`Start ${params.title}`} onPress={params.onStart} />
        <PillButton label="Move" icon={ArrowRightLeft} variant="tonal" grow accessibilityLabel={`Move ${params.title}`} onPress={params.onMove} />
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground glow={theme.phaseGradients[phaseMood]} glowOpacity={PHASE_GLOW_OPACITY} />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topHeader}>
          <Text style={[styles.dateText, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
            {dateFormatted}
          </Text>

          <View style={styles.headerActions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              style={[styles.iconButton, cardStyle]}
              onPress={toggleTheme}
              activeOpacity={0.8}
            >
              {isDark ? <Moon size={19} color={theme.text} strokeWidth={2} /> : <Sun size={19} color={theme.text} strokeWidth={2} />}
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                overdueCount > 0 ? `Notifications, ${overdueCount} tasks need attention` : 'Notifications and quiet hours'
              }
              style={[styles.iconButton, cardStyle]}
              onPress={onOpenNotifications}
              activeOpacity={0.8}
            >
              <Bell size={19} color={theme.text} strokeWidth={2} />
              {overdueCount > 0 ? (
                <View style={[styles.bellBadge, { backgroundColor: theme.indicators.badgeRed, borderColor: theme.background }]}>
                  <Text style={[styles.bellBadgeText, TABULAR_NUMS_STYLE, { fontFamily: FONTS.urbanistBold }]}>
                    {overdueCount > 9 ? '9+' : overdueCount}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarBottomPadding }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} tintColor={theme.accent} colors={[theme.accent]} />
          }
        >
          <Text accessibilityRole="header" style={[styles.headline, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            <Text style={{ fontFamily: FONTS.urbanistBold }}>{greeting}.</Text>
            {'\n'}
            {headline.map((seg, i) => (
              <Text key={i} style={seg.bold ? { fontFamily: FONTS.urbanistBold } : undefined}>
                {seg.text}
              </Text>
            ))}
          </Text>

          <View style={[styles.energyCard, cardStyle]}>
            <CircadianWave
              currentHour={nowParts.decimalHour}
              routine={activeRoutineAtom}
              boosts={selectedEnergyBoostOptionsAtom}
              biometrics={dailyBiometrics}
              adaptiveProfile={adaptiveProfile}
              height={150}
            />
            <View style={styles.energyFooter}>
              <Text style={[styles.energyHintText, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                {energyForecastText}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Why is my energy like this?"
                onPress={() => setWhySheetVisible(true)}
                style={styles.whyLinkBtn}
              >
                <HelpCircle size={15} color={theme.accent} strokeWidth={2.2} />
                <Text style={[styles.whyLinkText, { color: theme.accent, fontFamily: FONTS.urbanistBold }]}>Why?</Text>
              </TouchableOpacity>
            </View>
          </View>

          {firstRunTipIndex !== null ? (
            <View style={[styles.guideCard, { backgroundColor: theme.tints.accentTint.bg, borderColor: theme.tints.accentTint.bg }]}>
              <View style={styles.guideHeaderRow}>
                <Text style={[styles.guideTitle, { color: theme.tints.accentTint.text, fontFamily: FONTS.urbanistBold }]}>
                  Getting started
                </Text>
                <Text style={[styles.guideStepText, TABULAR_NUMS_STYLE, { color: theme.tints.accentTint.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Tip {firstRunTipIndex + 1} of {FIRST_RUN_TIPS.length}
                </Text>
              </View>
              <Text style={[styles.guideBody, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                {FIRST_RUN_TIPS[firstRunTipIndex]}
              </Text>
              <View style={styles.heroButtonsRow}>
                <PillButton label="Skip" variant="outline" grow accessibilityLabel="Skip guide" onPress={dismissFirstRunGuide} />
                <PillButton
                  label={firstRunTipIndex === FIRST_RUN_TIPS.length - 1 ? 'Got it' : 'Next'}
                  grow
                  accessibilityLabel={firstRunTipIndex === FIRST_RUN_TIPS.length - 1 ? 'Got it' : 'Next tip'}
                  onPress={advanceFirstRunGuide}
                />
              </View>
            </View>
          ) : null}

          {tasksError ? (
            <View style={[styles.errorBanner, { backgroundColor: theme.primarySurface, borderColor: theme.error }]}>
              <Text style={[styles.errorBannerText, { color: theme.error, fontFamily: FONTS.urbanistMedium }]}>{tasksError}</Text>
              <PillButton label="Retry" icon={RefreshCw} variant="danger" accessibilityLabel="Retry loading tasks" onPress={() => void handleRefresh()} />
            </View>
          ) : null}

          {renderSectionTitle('Up', 'next')}

          {tasksLoading && tasks.length === 0 ? (
            <View style={[styles.heroCard, cardStyle, styles.centered]}>
              <ActivityIndicator color={theme.accent} />
              <Text style={[styles.laterEmptyText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                Loading today&apos;s plan...
              </Text>
            </View>
          ) : activeFocusSession ? (
            <View style={[styles.heroCard, { backgroundColor: theme.tints.accentTint.bg, borderColor: theme.accent }]}>
              <View style={styles.heroTopRow}>
                <Chip label="In progress" tone="peach" />
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open focus timer view" onPress={openFocusModal} style={styles.timerPillBtn}>
                  <Text style={[styles.liveTimerText, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                    {formatDurationMMSS(computeFocusRemainingMs(activeFocusSession, nowTick))}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={[styles.heroTaskTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]} numberOfLines={3}>
                {activeFocusSession.taskTitle}
              </Text>
              <View style={styles.heroButtonsRow}>
                <PillButton
                  label={activeFocusSession.status === 'paused' ? 'Resume' : 'Pause'}
                  icon={activeFocusSession.status === 'paused' ? Play : Pause}
                  variant="tonal"
                  grow
                  accessibilityLabel={activeFocusSession.status === 'paused' ? 'Resume task' : 'Pause task'}
                  onPress={() => {
                    if (activeFocusSession.status === 'paused') void resumeFocus();
                    else void pauseFocus();
                  }}
                />
                <PillButton label="Done" icon={Check} grow accessibilityLabel="Mark task done" onPress={() => void finishFocus('done')} />
              </View>
            </View>
          ) : agenda.upNextTask && agenda.upNextTask.task ? (
            renderTaskHero({
              title: agenda.upNextTask.title,
              category: agenda.upNextTask.category,
              categoryLabel: agenda.upNextTask.categoryLabel,
              when: formatTimeUntilStart(agenda.upNextTask.startMinutes, nowParts.minutesFromMidnight),
              meta: `${formatTimeForDisplay(agenda.upNextTask.startTime)} – ${formatTimeForDisplay(agenda.upNextTask.endTime)}`,
              onEdit: () => onEditTask?.(agenda.upNextTask!.task!),
              onStart: () => void startFocus(agenda.upNextTask!.task!),
              onMove: () => onReplan?.(),
            })
          ) : fallbackUnscheduledTask ? (
            renderTaskHero({
              title: fallbackUnscheduledTask.title,
              category: fallbackUnscheduledTask.taskCategory || fallbackUnscheduledTask.category || 'deep_work',
              categoryLabel: getCategoryPlainLabel(fallbackUnscheduledTask.taskCategory || fallbackUnscheduledTask.category),
              when: 'Not timed yet',
              meta: `${fallbackUnscheduledTask.durationMinutes || fallbackUnscheduledTask.estimatedDurationMinutes} min`,
              onEdit: () => onEditTask?.(fallbackUnscheduledTask),
              onStart: () => void startFocus(fallbackUnscheduledTask),
              onMove: () => onEditTask?.(fallbackUnscheduledTask),
            })
          ) : !hasAnyActiveTask ? (
            <View style={[styles.heroCard, cardStyle]}>
              <Text style={[styles.emptyHeadline, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Nothing planned yet. Add your first task and Cadence will suggest the best time for it.
              </Text>
              <PillButton label="Add task" accessibilityLabel="Add your first task" onPress={onAddTask} style={styles.emptyBtn} />
            </View>
          ) : null}

          <View style={styles.laterSection}>
            {renderSectionTitle('Later', 'today')}

            {agenda.laterToday.length === 0 ? (
              <Text style={[styles.laterEmptyText, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                {agenda.upNextTask || activeFocusSession ? 'Nothing else scheduled for today.' : 'No timed blocks remaining today.'}
              </Text>
            ) : (
              <View style={styles.laterList}>
                {agenda.laterToday.map((item) => {
                  const canTap = Boolean(item.task || (item.timetableClassId && item.occurrenceDate));
                  return (
                    <TouchableOpacity
                      key={item.id}
                      accessibilityRole={canTap ? 'button' : undefined}
                      accessibilityLabel={`${formatTimeForDisplay(item.startTime)}, ${item.title}`}
                      disabled={!canTap}
                      onPress={() => {
                        if (item.task) {
                          onEditTask?.(item.task);
                        } else if (item.timetableClassId && item.occurrenceDate) {
                          Alert.alert(
                            item.title,
                            `Weekly class (${formatTimeForDisplay(item.startTime)} – ${formatTimeForDisplay(item.endTime)}). Skip today only?`,
                            [
                              { text: 'Keep class', style: 'cancel' },
                              {
                                text: 'Skip today',
                                style: 'destructive',
                                onPress: () => {
                                  void useTimetableStore.getState().skipOccurrenceDate(item.timetableClassId!, item.occurrenceDate!);
                                },
                              },
                            ]
                          );
                        }
                      }}
                      style={[styles.laterRow, cardStyle]}
                      activeOpacity={canTap ? 0.8 : 1}
                    >
                      <Text style={[styles.laterTime, TABULAR_NUMS_STYLE, { color: theme.accent, fontFamily: FONTS.urbanistBold }]}>
                        {formatTimeForDisplay(item.startTime)}
                      </Text>
                      <Text style={[styles.laterTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]} numberOfLines={2}>
                        {item.title}
                      </Text>
                      {item.kind === 'class' ? <Chip label="Class" tone="sky" /> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>

        <EnergyWhySheet
          visible={whySheetVisible}
          onClose={() => setWhySheetVisible(false)}
          currentHour={nowParts.decimalHour}
          routine={activeRoutineAtom}
          boosts={selectedEnergyBoostOptionsAtom}
          biometrics={dailyBiometrics}
          adaptiveProfile={adaptiveProfile}
          explanation={whyExplanation}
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
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 4,
  },
  dateText: { fontSize: 15, flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 19,
    height: 19,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 10 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 14,
  },
  headline: {
    fontSize: 31,
    lineHeight: 39,
    letterSpacing: -0.5,
    marginBottom: 10,
  },
  energyCard: {
    borderRadius: 26,
    borderWidth: 1,
    paddingTop: 12,
    paddingBottom: 6,
    overflow: 'hidden',
  },
  energyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 8,
    gap: 8,
  },
  energyHintText: { flex: 1, fontSize: 14 },
  whyLinkBtn: {
    minHeight: 48,
    minWidth: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  whyLinkText: { fontSize: 14 },
  sectionTitle: {
    fontSize: 24,
    letterSpacing: -0.3,
    marginTop: 14,
  },
  heroCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  centered: { alignItems: 'center' },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  tagRow: { flexDirection: 'row', gap: 6, flexShrink: 1 },
  countdownText: { fontSize: 13 },
  timerPillBtn: { minHeight: 48, justifyContent: 'center' },
  liveTimerText: { fontSize: 26 },
  heroTaskTitle: { fontSize: 22, lineHeight: 28 },
  heroMeta: { fontSize: 14.5, marginTop: 4 },
  heroButtonsRow: { flexDirection: 'row', gap: 10 },
  emptyHeadline: { fontSize: 17, lineHeight: 24 },
  emptyBtn: { alignSelf: 'flex-start' },
  guideCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  guideHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  guideTitle: { fontSize: 14 },
  guideStepText: { fontSize: 12.5 },
  guideBody: { fontSize: 16, lineHeight: 22 },
  errorBanner: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  errorBannerText: { flex: 1, fontSize: 13.5 },
  laterSection: { gap: 12 },
  laterEmptyText: { fontSize: 14.5, paddingVertical: 4 },
  laterList: { gap: 8 },
  laterRow: {
    minHeight: 56,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  laterTime: { fontSize: 14, minWidth: 66 },
  laterTitle: { flex: 1, fontSize: 15.5 },
});
