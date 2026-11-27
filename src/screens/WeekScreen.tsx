import React, { useMemo } from 'react';
import {
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { useTaskStore } from '../store/useTaskStore';
import { getDeviceTimezone, getLocalDateString, utcIsoToLocalParts } from '../utils/timezone';
import { formatDateForDisplay, formatTimeForDisplay } from '../utils/timePickerUtils';
import type { Task } from '../types/task';

interface WeekScreenProps {
  onNavigateTab?: (tab: NavTab) => void;
  onAddTask?: () => void;
  onEditTask?: (task: Task) => void;
  onLongPressAi?: () => void;
}

export const WeekScreen: React.FC<WeekScreenProps> = ({
  onNavigateTab,
  onAddTask,
  onEditTask,
  onLongPressAi,
}) => {
  const { theme, isDark } = useTheme();
  const bottomPad = useTabBarBottomPadding();
  const tasks = useTaskStore((s) => s.tasks);
  const timeZone = getDeviceTimezone();
  const todayStr = getLocalDateString(new Date(), timeZone);

  const upcomingTasks = useMemo(() => {
    return tasks
      .filter((t) => !t.isCompleted)
      .slice()
      .sort((a, b) => {
        const sa = a.scheduledStartTime || a.scheduled_start || '9999';
        const sb = b.scheduledStartTime || b.scheduled_start || '9999';
        return sa.localeCompare(sb);
      });
  }, [tasks]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <Text style={[styles.heading, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            Week
          </Text>
          <Text style={[styles.subheading, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
            {upcomingTasks.length} {upcomingTasks.length === 1 ? 'task' : 'tasks'} planned
          </Text>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
        >
          {upcomingTasks.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
              <Text style={[styles.emptyTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                No upcoming tasks
              </Text>
              <Text style={[styles.emptySub, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                Add a task to start planning your week.
              </Text>
              {onAddTask ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Add task"
                  style={[styles.addBtn, { backgroundColor: theme.primaryOlive }]}
                  onPress={onAddTask}
                >
                  <Text style={[styles.addBtnText, { fontFamily: FONTS.urbanistBold }]}>
                    Add task
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            upcomingTasks.map((task) => {
              const rawStart = task.scheduledStartTime || task.scheduled_start;
              const localParts = rawStart ? utcIsoToLocalParts(rawStart, timeZone) : null;
              const whenLabel = localParts
                ? `${localParts.dateStr === todayStr ? 'Today' : formatDateForDisplay(localParts.dateStr)} · ${formatTimeForDisplay(localParts.hhmm)}`
                : 'Unscheduled';

              return (
                <TouchableOpacity
                  key={task.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${task.title}, ${whenLabel}`}
                  onPress={() => onEditTask?.(task)}
                  style={[styles.taskRow, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                  activeOpacity={0.82}
                >
                  <View style={styles.rowTextWrap}>
                    <Text style={[styles.rowTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                      {task.title}
                    </Text>
                    <Text style={[styles.rowMeta, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                      {whenLabel} · {task.durationMinutes || task.estimatedDurationMinutes}m
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>

        <CadenceTabBar
          activeTab="Week"
          onSelectTab={onNavigateTab || (() => {})}
          onPressAdd={onAddTask || (() => {})}
          onLongPressAi={onLongPressAi}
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
  header: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  heading: { fontSize: 32 },
  subheading: { fontSize: 14, marginTop: 2 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 10,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: 'flex-start',
    gap: 8,
  },
  emptyTitle: { fontSize: 17 },
  emptySub: { fontSize: 14 },
  addBtn: {
    marginTop: 6,
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtnText: { fontSize: 15, color: '#0A0B0D' },
  taskRow: {
    minHeight: 60,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  rowTextWrap: { gap: 4 },
  rowTitle: { fontSize: 16 },
  rowMeta: { fontSize: 13 },
});
