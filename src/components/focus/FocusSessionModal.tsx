import React, { useEffect, useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Stop } from 'react-native-svg';
import { Check, ChevronDown, Contrast, Pause, Play } from 'lucide-react-native';
import { SafeAreaView } from '../common/SafeArea';
import { DotMatrixBackground } from '../common/DotMatrixBackground';
import { PillButton } from '../ui/PillButton';
import { useTheme } from '../../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../../theme/typography';
import { useFocusStore } from '../../store/useFocusStore';
import {
  computeFocusElapsedMs,
  computeFocusProgressRatio,
  computeFocusRemainingMs,
  formatDurationMMSS,
} from '../../utils/focusSessionMath';

const DIAL = 280;
const STROKE = 14;
const R = DIAL / 2 - 30;
const CIRC = 2 * Math.PI * R;
const TICKS = Array.from({ length: 60 }, (_, i) => i);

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
  const c = DIAL / 2;

  return (
    <Modal
      visible={isModalOpen}
      animationType="slide"
      onRequestClose={closeModal}
      onShow={() => setNowMs(Date.now())}
    >
      <View style={[styles.root, { backgroundColor: theme.background }]}>
        <DotMatrixBackground glow={theme.phaseGradients.peak} glowOpacity={0.45} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.topRow}>
            <Text accessibilityRole="header" style={[styles.screenTitle, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
              Focus <Text style={{ fontFamily: FONTS.urbanistBold }}>session</Text>
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Minimize focus timer"
              onPress={closeModal}
              style={[styles.minimizeBtn, { backgroundColor: theme.cardGlassBg, borderColor: theme.cardGlassBorder }]}
            >
              <ChevronDown size={22} color={theme.text} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>

          <View style={styles.centerBody}>
            <Text style={[styles.taskTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]} numberOfLines={2}>
              {activeSession.taskTitle}
            </Text>
            <Text style={[styles.subtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
              {isFinished
                ? `${activeSession.plannedMinutes} min block complete`
                : isPaused
                  ? 'Paused. Resume whenever you are ready.'
                  : 'The timer keeps running if you switch apps.'}
            </Text>

            <View
              style={styles.dial}
              accessible
              accessibilityRole="progressbar"
              accessibilityLabel={`${formatDurationMMSS(remainingMs)} remaining of ${activeSession.plannedMinutes} minutes`}
              accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
            >
              <Svg width={DIAL} height={DIAL} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="focusArc" x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={theme.accentGradient[0]} />
                    <Stop offset="1" stopColor={theme.accentGradient[1]} />
                  </LinearGradient>
                </Defs>
                {TICKS.map((i) => {
                  const a = (i / 60) * 2 * Math.PI;
                  const long = i % 5 === 0;
                  const r1 = DIAL / 2 - 4;
                  const r2 = r1 - (long ? 10 : 5);
                  return (
                    <Line
                      key={i}
                      x1={c + r1 * Math.sin(a)}
                      y1={c - r1 * Math.cos(a)}
                      x2={c + r2 * Math.sin(a)}
                      y2={c - r2 * Math.cos(a)}
                      stroke={long ? theme.secondaryText : theme.border}
                      strokeWidth={long ? 2 : 1.2}
                      strokeLinecap="round"
                    />
                  );
                })}
                <Circle cx={c} cy={c} r={R} stroke={theme.secondarySurface} strokeWidth={STROKE} fill="none" />
                <Circle
                  cx={c}
                  cy={c}
                  r={R}
                  stroke="url(#focusArc)"
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={`${CIRC * Math.max(progress, 0.001)} ${CIRC}`}
                  transform={`rotate(-90 ${c} ${c})`}
                />
              </Svg>
              <Text style={[styles.timerText, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                {isFinished ? '00:00' : formatDurationMMSS(remainingMs)}
              </Text>
              <Text style={[styles.elapsedLabel, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
                {elapsedMinutes} of {activeSession.plannedMinutes} min
              </Text>
            </View>

            <Text style={[styles.statsNote, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
              Today {stats.todayFocusedMinutes}m focused · {stats.currentStreakDays}-day streak
            </Text>
          </View>

          <View style={styles.controlsArea}>
            {!isFinished && (
              <PillButton
                size="lg"
                icon={isPaused ? Play : Pause}
                label={isPaused ? 'Resume' : 'Pause'}
                accessibilityLabel={isPaused ? 'Resume focus timer' : 'Pause focus timer'}
                onPress={() => {
                  setNowMs(Date.now());
                  void (isPaused ? resumeFocus() : pauseFocus());
                }}
              />
            )}
            <View style={styles.finishRow}>
              <PillButton
                grow
                icon={Check}
                label="Done"
                variant={isFinished ? 'filled' : 'tonal'}
                accessibilityLabel="Finish and mark task done"
                onPress={() => void finishFocus('done')}
              />
              <PillButton
                grow
                icon={Contrast}
                label="Partly done"
                variant="tonal"
                accessibilityLabel="Finish partly done"
                onPress={() => void finishFocus('partly_done')}
              />
            </View>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Stop focus session without logging"
              style={styles.stopLink}
              onPress={() => void finishFocus('stop')}
            >
              <Text style={[styles.stopText, { color: theme.error, fontFamily: FONTS.urbanistSemiBold }]}>
                Stop without logging
              </Text>
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: Platform.OS === 'android' ? 20 : 12,
    paddingBottom: 24,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  screenTitle: { fontSize: 28, letterSpacing: -0.4 },
  minimizeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBody: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  taskTitle: {
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 24,
  },
  dial: {
    width: DIAL,
    height: DIAL,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  timerText: {
    fontSize: 54,
  },
  elapsedLabel: {
    fontSize: 14,
    marginTop: 4,
  },
  statsNote: { fontSize: 13.5 },
  controlsArea: { gap: 10 },
  finishRow: {
    flexDirection: 'row',
    gap: 10,
  },
  stopLink: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopText: { fontSize: 14 },
});
