import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ArrowRightLeft, Bell, Check, HelpCircle, Moon, Pause, Play, Sun } from 'lucide-react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { EnergyWhySheet } from '../components/energy/EnergyWhySheet';
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import { useTheme } from '../theme/useTheme';
import { ACTIVITY_COLORS, CadenceActivity } from '../theme/colors';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { useEnergyStore } from '../store/useEnergyStore';
import { useTaskStore } from '../store/useTaskStore';
import { useCalendarStore } from '../store/useCalendarStore';
import { useTimetableStore } from '../store/useTimetableStore';
import { useFocusStore } from '../store/useFocusStore';
import { getEnergyForecastSummary } from '../engine/circadianEngine';
import { getDeviceTimezone, getLocalTimeParts } from '../utils/timezone';
import { expandTimetableClassesForWindow } from '../utils/timetableParser';
import { computeFocusRemainingMs, formatDurationMMSS } from '../utils/focusSessionMath';
import { formatTimeForDisplay } from '../utils/timePickerUtils';
import {
  buildTodayAgenda,
  formatTimeUntilStart,
  getCategoryPlainLabel,
  getPlainEnergyWhySentence,
  getTimeGreeting,
} from '../utils/todaySummary';
import type { Task } from '../types/task';

interface TodayScreenProps {
  onNavigateTab?: (tab: NavTab) => void;
  onAddTask?: () => void;
  onEditTask?: (task: Task) => void;
  onReplan?: (reason?: string) => void;
  onOpenNotifications?: () => void;
  onLongPressAi?: () => void;
}

export const TodayScreen: React.FC<TodayScreenProps> = ({
  onNavigateTab,
  onAddTask,
  onEditTask,
  onReplan,
  onOpenNotifications,
  onLongPressAi,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const tabBarBottomPadding = useTabBarBottomPadding();
  const { dailyBiometrics, activeRoutineAtom, selectedEnergyBoostOptionsAtom } = useEnergyStore();
  const { tasks, fetchTasks, overdueTasksCountSelector } = useTaskStore();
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
  const timeZone = getDeviceTimezone();
  const isTimerRunning = activeFocusSession?.status === 'running';

  useEffect(() => {
    fetchTasks().catch(() => {});
  }, [fetchTasks]);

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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topHeader}>
          <View style={styles.greetingCol}>
            <Text style={[styles.greetingTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              {greeting}
            </Text>
            <Text style={[styles.dateSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
              {dateFormatted}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              style={[styles.iconButton, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
              onPress={toggleTheme}
              activeOpacity={0.8}
            >
              {isDark ? (
                <Moon size={19} color={theme.text} strokeWidth={2} />
              ) : (
                <Sun size={19} color={theme.text} strokeWidth={2} />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={
                overdueCount > 0
                  ? `Notifications, ${overdueCount} tasks need attention`
                  : 'Notifications and quiet hours'
              }
              style={[styles.iconButton, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
              onPress={onOpenNotifications}
              activeOpacity={0.8}
            >
              <Bell size={19} color={theme.text} strokeWidth={2} />
              {overdueCount > 0 ? (
                <View style={[styles.bellBadge, { backgroundColor: theme.indicators.badgeRed }]}>
                  <Text style={[styles.bellBadgeText, TABULAR_NUMS_STYLE]}>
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
        >
          {activeFocusSession ? (
            <View
              style={[
                styles.heroCard,
                { backgroundColor: theme.tints.oliveTint.bg, borderColor: theme.primaryOlive },
              ]}
            >
              <View style={styles.heroTopRow}>
                <View style={[styles.statusBadge, { backgroundColor: theme.primaryOlive }]}>
                  <Text style={[styles.statusBadgeText, { fontFamily: FONTS.urbanistBold }]}>
                    In progress
                  </Text>
                </View>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Open focus timer view"
                  onPress={openFocusModal}
                  style={styles.timerPillBtn}
                >
                  <Text
                    style={[
                      styles.liveTimerText,
                      TABULAR_NUMS_STYLE,
                      { color: theme.text, fontFamily: FONTS.urbanistBold },
                    ]}
                  >
                    {formatDurationMMSS(computeFocusRemainingMs(activeFocusSession, nowTick))}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={[styles.heroTaskTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                {activeFocusSession.taskTitle}
              </Text>

              <View style={styles.heroButtonsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={activeFocusSession.status === 'paused' ? 'Resume task' : 'Pause task'}
                  style={[
                    styles.secondaryHeroBtn,
                    { backgroundColor: theme.primarySurface, borderColor: theme.border },
                  ]}
                  onPress={() => {
                    if (activeFocusSession.status === 'paused') {
                      void resumeFocus();
                    } else {
                      void pauseFocus();
                    }
                  }}
                  activeOpacity={0.82}
                >
                  {activeFocusSession.status === 'paused' ? (
                    <Play size={16} color={theme.text} strokeWidth={2.2} />
                  ) : (
                    <Pause size={16} color={theme.text} strokeWidth={2.2} />
                  )}
                  <Text style={[styles.secondaryHeroBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    {activeFocusSession.status === 'paused' ? 'Resume' : 'Pause'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Mark task done"
                  style={[styles.primaryHeroBtn, { backgroundColor: theme.primaryOlive }]}
                  onPress={() => {
                    void finishFocus('done');
                  }}
                  activeOpacity={0.85}
                >
                  <Check size={17} color="#0A0B0D" strokeWidth={2.5} />
                  <Text style={[styles.primaryHeroBtnText, { fontFamily: FONTS.urbanistBold }]}>
                    Done
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : agenda.upNextTask && agenda.upNextTask.task ? (
            <View
              style={[
                styles.heroCard,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
            >
              <View style={styles.heroTopRow}>
                <Text style={[styles.eyebrowText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  Up next
                </Text>
                <Text
                  style={[
                    styles.countdownText,
                    TABULAR_NUMS_STYLE,
                    { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold },
                  ]}
                >
                  {formatTimeUntilStart(agenda.upNextTask.startMinutes, nowParts.minutesFromMidnight)}
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Edit ${agenda.upNextTask.title}`}
                onPress={() => onEditTask?.(agenda.upNextTask!.task!)}
                activeOpacity={0.75}
              >
                <Text style={[styles.heroTaskTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {agenda.upNextTask.title}
                </Text>

                <View style={styles.heroMetaRow}>
                  <Text
                    style={[
                      styles.heroTimeText,
                      TABULAR_NUMS_STYLE,
                      { color: theme.text, fontFamily: FONTS.urbanistSemiBold },
                    ]}
                  >
                    {formatTimeForDisplay(agenda.upNextTask.startTime)} – {formatTimeForDisplay(agenda.upNextTask.endTime)}
                  </Text>

                  <View
                    style={[
                      styles.categoryChip,
                      { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.categoryDot,
                        { backgroundColor: renderCategoryColor(agenda.upNextTask.category) },
                      ]}
                    />
                    <Text style={[styles.categoryChipText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                      {agenda.upNextTask.categoryLabel}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>

              <View style={styles.heroButtonsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Start ${agenda.upNextTask.title}`}
                  style={[styles.primaryHeroBtn, { backgroundColor: theme.primaryOlive }]}
                  onPress={() => {
                    void startFocus(agenda.upNextTask!.task!);
                  }}
                  activeOpacity={0.85}
                >
                  <Play size={16} color="#0A0B0D" strokeWidth={2.4} />
                  <Text style={[styles.primaryHeroBtnText, { fontFamily: FONTS.urbanistBold }]}>
                    Start
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${agenda.upNextTask.title}`}
                  style={[
                    styles.secondaryHeroBtn,
                    { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                  ]}
                  onPress={() => onReplan?.()}
                  activeOpacity={0.82}
                >
                  <ArrowRightLeft size={16} color={theme.text} strokeWidth={2} />
                  <Text style={[styles.secondaryHeroBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Move
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : fallbackUnscheduledTask ? (
            <View
              style={[
                styles.heroCard,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
            >
              <View style={styles.heroTopRow}>
                <Text style={[styles.eyebrowText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                  Up next
                </Text>
                <Text style={[styles.countdownText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  Not timed yet
                </Text>
              </View>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Edit ${fallbackUnscheduledTask.title}`}
                onPress={() => onEditTask?.(fallbackUnscheduledTask)}
                activeOpacity={0.75}
              >
                <Text style={[styles.heroTaskTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {fallbackUnscheduledTask.title}
                </Text>

                <View style={styles.heroMetaRow}>
                  <Text
                    style={[
                      styles.heroTimeText,
                      TABULAR_NUMS_STYLE,
                      { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium },
                    ]}
                  >
                    {fallbackUnscheduledTask.durationMinutes || fallbackUnscheduledTask.estimatedDurationMinutes} min
                  </Text>

                  <View
                    style={[
                      styles.categoryChip,
                      { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                    ]}
                  >
                    <View
                      style={[
                        styles.categoryDot,
                        {
                          backgroundColor: renderCategoryColor(
                            fallbackUnscheduledTask.taskCategory || fallbackUnscheduledTask.category || 'deep_work'
                          ),
                        },
                      ]}
                    />
                    <Text style={[styles.categoryChipText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                      {getCategoryPlainLabel(fallbackUnscheduledTask.taskCategory || fallbackUnscheduledTask.category)}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>

              <View style={styles.heroButtonsRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Start ${fallbackUnscheduledTask.title}`}
                  style={[styles.primaryHeroBtn, { backgroundColor: theme.primaryOlive }]}
                  onPress={() => {
                    void startFocus(fallbackUnscheduledTask);
                  }}
                  activeOpacity={0.85}
                >
                  <Play size={16} color="#0A0B0D" strokeWidth={2.4} />
                  <Text style={[styles.primaryHeroBtnText, { fontFamily: FONTS.urbanistBold }]}>
                    Start
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Move ${fallbackUnscheduledTask.title}`}
                  style={[
                    styles.secondaryHeroBtn,
                    { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                  ]}
                  onPress={() => onEditTask?.(fallbackUnscheduledTask)}
                  activeOpacity={0.82}
                >
                  <ArrowRightLeft size={16} color={theme.text} strokeWidth={2} />
                  <Text style={[styles.secondaryHeroBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Move
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : !hasAnyActiveTask ? (
            <View
              style={[
                styles.heroCard,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.emptyHeadline, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Nothing planned yet. Add your first task.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Add your first task"
                style={[styles.primaryHeroBtn, { backgroundColor: theme.primaryOlive, marginTop: 14, alignSelf: 'flex-start', paddingHorizontal: 22 }]}
                onPress={onAddTask}
                activeOpacity={0.85}
              >
                <Text style={[styles.primaryHeroBtnText, { fontFamily: FONTS.urbanistBold }]}>
                  Add task
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <View
            style={[
              styles.energyHintRow,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
          >
            <View style={styles.energyHintLeft}>
              <View style={[styles.energyDot, { backgroundColor: theme.primaryOlive }]} />
              <Text
                style={[
                  styles.energyHintText,
                  TABULAR_NUMS_STYLE,
                  { color: theme.text, fontFamily: FONTS.urbanistMedium },
                ]}
              >
                {energyForecastText}
              </Text>
            </View>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Why is my energy like this?"
              onPress={() => setWhySheetVisible(true)}
              style={styles.whyLinkBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <HelpCircle size={15} color={theme.primaryOlive} strokeWidth={2.2} />
              <Text style={[styles.whyLinkText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                Why?
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.laterSection}>
            <Text style={[styles.sectionHeading, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              Later today
            </Text>

            {agenda.laterToday.length === 0 ? (
              <Text style={[styles.laterEmptyText, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                {agenda.upNextTask || activeFocusSession
                  ? 'Nothing else scheduled for today.'
                  : 'No timed blocks remaining today.'}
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
                                  void useTimetableStore
                                    .getState()
                                    .skipOccurrenceDate(item.timetableClassId!, item.occurrenceDate!);
                                },
                              },
                            ]
                          );
                        }
                      }}
                      style={[
                        styles.laterRow,
                        { backgroundColor: theme.primarySurface, borderColor: theme.border },
                      ]}
                      activeOpacity={canTap ? 0.8 : 1}
                    >
                      <Text
                        style={[
                          styles.laterTime,
                          TABULAR_NUMS_STYLE,
                          { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold },
                        ]}
                      >
                        {formatTimeForDisplay(item.startTime)}
                      </Text>

                      <Text
                        style={[styles.laterTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>

                      {item.kind === 'class' ? (
                        <View style={[styles.classTag, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}>
                          <Text style={[styles.classTagText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                            Class
                          </Text>
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>

        <CadenceTabBar
          activeTab="Today"
          onSelectTab={(tab) => onNavigateTab?.(tab)}
          onPressAdd={onAddTask || (() => {})}
          onLongPressAi={onLongPressAi}
        />

        <EnergyWhySheet
          visible={whySheetVisible}
          onClose={() => setWhySheetVisible(false)}
          currentHour={nowParts.decimalHour}
          routine={activeRoutineAtom}
          boosts={selectedEnergyBoostOptionsAtom}
          biometrics={dailyBiometrics}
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
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 0,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 10,
  },
  greetingCol: { flex: 1 },
  greetingTitle: { fontSize: 28, lineHeight: 34 },
  dateSubtitle: { fontSize: 14, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  bellBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    gap: 14,
  },
  heroCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  eyebrowText: {
    fontSize: 13,
    letterSpacing: 0.4,
  },
  countdownText: { fontSize: 13 },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  statusBadgeText: {
    fontSize: 12,
    color: '#0A0B0D',
  },
  timerPillBtn: {
    minHeight: 36,
    justifyContent: 'center',
  },
  liveTimerText: { fontSize: 22 },
  heroTaskTitle: {
    fontSize: 21,
    lineHeight: 27,
    marginBottom: 10,
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  heroTimeText: { fontSize: 15 },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1,
  },
  categoryDot: { width: 7, height: 7, borderRadius: 3.5 },
  categoryChipText: { fontSize: 12.5 },
  heroButtonsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryHeroBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryHeroBtnText: { fontSize: 15, color: '#0A0B0D' },
  secondaryHeroBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryHeroBtnText: { fontSize: 15 },
  emptyHeadline: { fontSize: 17, lineHeight: 24 },
  energyHintRow: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  energyHintLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  energyDot: { width: 8, height: 8, borderRadius: 4 },
  energyHintText: { flex: 1, fontSize: 14 },
  whyLinkBtn: {
    minHeight: 44,
    minWidth: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  whyLinkText: { fontSize: 14 },
  laterSection: { marginTop: 4, gap: 10 },
  sectionHeading: { fontSize: 14 },
  laterEmptyText: { fontSize: 14, paddingVertical: 6 },
  laterList: { gap: 8 },
  laterRow: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  laterTime: { fontSize: 14, minWidth: 62 },
  laterTitle: { flex: 1, fontSize: 15 },
  classTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  classTagText: { fontSize: 11 },
});
