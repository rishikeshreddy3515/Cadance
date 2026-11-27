import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from '../common/SafeArea';
import { useTheme } from '../../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../../theme/typography';
import { useFocusStore } from '../../store/useFocusStore';
import {
  computeFocusElapsedMs,
  computeFocusProgressRatio,
  computeFocusRemainingMs,
  formatDurationMMSS,
} from '../../utils/focusSessionMath';

export const FocusSessionModal: React.FC = () => {
  const { theme } = useTheme();
  const activeSession = useFocusStore((s) => s.activeSession);
  const stats = useFocusStore((s) => s.stats);
  const isModalOpen = useFocusStore((s) => s.isModalOpen);
  const pauseFocus = useFocusStore((s) => s.pauseFocus);
  const resumeFocus = useFocusStore((s) => s.resumeFocus);
  const finishFocus = useFocusStore((s) => s.finishFocus);
  const closeModal = useFocusStore((s) => s.closeModal);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeSession || activeSession.status !== 'running' || !isModalOpen) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, [activeSession, isModalOpen]);

  if (!activeSession || !isModalOpen) return null;

  const remainingMs = computeFocusRemainingMs(activeSession, nowMs);
  const elapsedMs = computeFocusElapsedMs(activeSession, nowMs);
  const progress = computeFocusProgressRatio(activeSession, nowMs);
  const elapsedMinutes = Math.floor(elapsedMs / 60_000);
  const isFinished = remainingMs === 0;
  const isPaused = activeSession.status === 'paused';

  return (
    <Modal
      visible={isModalOpen}
      animationType="slide"
      onRequestClose={closeModal}
      onShow={() => setNowMs(Date.now())}
    >
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.topRow}>
          <Text style={[styles.eyebrow, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
            CALM FOCUS SESSION
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Minimize focus timer"
            onPress={closeModal}
            style={[styles.minimizeBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
          >
            <Text style={{ color: theme.text, fontSize: 13, fontWeight: '600' }}>Minimize</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.centerBody}>
          <Text style={[styles.taskTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]} numberOfLines={2}>
            {activeSession.taskTitle}
          </Text>

          <Text style={[styles.subtitle, { color: theme.secondaryText }]}>
            {isFinished
              ? `${activeSession.plannedMinutes} min block complete`
              : isPaused
                ? 'Paused — resume whenever you are ready'
                : 'Timer continues running cleanly if you switch apps'}
          </Text>

          <View style={[styles.timerCircle, { borderColor: isFinished ? theme.primaryOlive : theme.border, backgroundColor: theme.primarySurface }]}>
            <Text style={[styles.timerText, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              {isFinished ? '00:00' : formatDurationMMSS(remainingMs)}
            </Text>
            <Text style={[styles.elapsedLabel, { color: theme.secondaryText }]}>
              {elapsedMinutes}m / {activeSession.plannedMinutes}m
            </Text>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: theme.secondarySurface }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round(progress * 100)}%`, backgroundColor: theme.primaryOlive },
              ]}
            />
          </View>

          <Text style={[styles.statsNote, { color: theme.secondaryText }]}>
            Today: {stats.todayFocusedMinutes}m focused · Streak: {stats.currentStreakDays}d
          </Text>
        </View>

        <View style={styles.controlsArea}>
          {!isFinished && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={isPaused ? 'Resume focus timer' : 'Pause focus timer'}
              style={[styles.primaryBtn, { backgroundColor: theme.primaryOlive }]}
              onPress={() => {
                if (isPaused) {
                  setNowMs(Date.now());
                  void resumeFocus();
                } else {
                  setNowMs(Date.now());
                  void pauseFocus();
                }
              }}
            >
              <Text style={[styles.primaryBtnText, { color: theme.background, fontFamily: FONTS.urbanistBold }]}>
                {isPaused ? '▶ Resume Focus' : '⏸ Pause'}
              </Text>
            </TouchableOpacity>
          )}

          <View style={styles.finishRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Finish and mark task done"
              style={[
                styles.finishBtn,
                {
                  backgroundColor: isFinished ? theme.primaryOlive : theme.primarySurface,
                  borderColor: isFinished ? theme.primaryOlive : theme.border,
                },
              ]}
              onPress={() => {
                void finishFocus('done');
              }}
            >
              <Text
                style={{
                  color: isFinished ? theme.background : theme.text,
                  fontWeight: '700',
                  fontSize: 14,
                }}
              >
                ✓ Done
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Finish partly done"
              style={[
                styles.finishBtn,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={() => {
                void finishFocus('partly_done');
              }}
            >
              <Text style={{ color: theme.text, fontWeight: '600', fontSize: 14 }}>
                ◐ Partly Done
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Stop focus session without logging"
            style={styles.stopLink}
            onPress={() => {
              void finishFocus('stop');
            }}
          >
            <Text style={{ color: '#EF4444', fontSize: 13.5, fontWeight: '600' }}>
              Stop Session
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'android' ? 20 : 12,
    paddingBottom: 32,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  eyebrow: { fontSize: 12, letterSpacing: 1.4 },
  minimizeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  centerBody: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  taskTitle: {
    fontSize: 24,
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 28,
  },
  timerCircle: {
    width: 230,
    height: 230,
    borderRadius: 115,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  timerText: {
    fontSize: 50,
    letterSpacing: 2,
  },
  elapsedLabel: {
    fontSize: 13,
    marginTop: 8,
  },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  statsNote: { fontSize: 12.5 },
  controlsArea: { gap: 12 },
  primaryBtn: {
    borderRadius: 20,
    paddingVertical: 16,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 16 },
  finishRow: {
    flexDirection: 'row',
    gap: 12,
  },
  finishBtn: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  stopLink: {
    alignItems: 'center',
    paddingVertical: 10,
  },
});
