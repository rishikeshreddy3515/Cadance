import React, { useMemo, useEffect, useState } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import { Canvas, Line, Circle, vec } from '@shopify/react-native-skia';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { useEnergyStore } from '../../store/useEnergyStore';
import { calculateCircadianPhases } from '../../engine/circadianEngine';
import {
  decimalHourToTime,
  getDeviceTimezone,
  getLocalTimeParts,
  timeToDecimalHour,
} from '../../utils/timezone';

interface RhythmPhase {
  timeHours: number;
  color: string;
  label: string;
}

interface RhythmRulerProps {
  currentHour?: number;
}

export const RhythmRuler: React.FC<RhythmRulerProps> = ({ currentHour: propHour }) => {
  const { theme, isDark } = useTheme();
  const activeRoutineAtom = useEnergyStore((s) => s.activeRoutineAtom);
  const [containerWidth, setContainerWidth] = useState(320);

  const [liveHour, setLiveHour] = useState(() => {
    return getLocalTimeParts(new Date(), getDeviceTimezone()).decimalHour;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveHour(getLocalTimeParts(new Date(), getDeviceTimezone()).decimalHour);
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  const currentHour = propHour !== undefined ? propHour : liveHour;
  const timeStr = useMemo(() => decimalHourToTime(currentHour), [currentHour]);

  const startHour = 6;
  const endHour = 22;
  const totalHours = endHour - startHour;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setContainerWidth(w);
  };

  // Phase markers driven dynamically by the user's personalized routine
  const phases: RhythmPhase[] = useMemo(() => {
    const computed = calculateCircadianPhases(activeRoutineAtom);
    const wakeH = timeToDecimalHour(activeRoutineAtom?.wakeTime || '06:30');
    const caffeineH = timeToDecimalHour(activeRoutineAtom?.caffeineCutoff || '14:00');
    const lunchH = (wakeH + 6.0) % 24;

    return [
      { timeHours: timeToDecimalHour(computed.morningPeakFocus.start), color: theme.indicators.peak, label: 'Peak' },
      { timeHours: lunchH, color: theme.indicators.meal, label: 'Meal' },
      { timeHours: timeToDecimalHour(computed.postprandialDip.start), color: theme.indicators.slump, label: 'Slump' },
      { timeHours: caffeineH, color: theme.indicators.caffeineCutoff, label: 'Caffeine cutoff' },
      { timeHours: timeToDecimalHour(computed.afternoonPeak.start), color: theme.indicators.peak, label: 'Second wind' },
    ];
  }, [activeRoutineAtom, theme]);

  const { ticks, nowX, phaseDots } = useMemo(() => {
    const tickList = [];
    const pad = 12;
    const usableW = Math.max(containerWidth - pad * 2, 100);
    const getX = (hour: number) => {
      const clamped = Math.max(startHour, Math.min(endHour, hour));
      return pad + ((clamped - startHour) / totalHours) * usableW;
    };

    const steps = totalHours * 2;
    const axisY = 66;

    for (let s = 0; s <= steps; s++) {
      const h = startHour + s * 0.5;
      const x = getX(h);
      const isMajor = s % 8 === 0;
      const isHalf = s % 2 === 0;

      const tickH = isMajor ? 18 : isHalf ? 12 : 7;
      tickList.push({
        id: s,
        p1: vec(x, axisY - tickH),
        p2: vec(x, axisY),
        color: isMajor
          ? isDark
            ? 'rgba(255, 255, 255, 0.75)'
            : 'rgba(0, 0, 0, 0.65)'
          : isDark
          ? 'rgba(255, 255, 255, 0.28)'
          : 'rgba(0, 0, 0, 0.18)',
        strokeWidth: isMajor ? 1.6 : 1.1,
      });
    }

    const calculatedNowX = getX(currentHour);
    const dots = phases
      .filter((p) => p.timeHours >= startHour && p.timeHours <= endHour)
      .map((p, idx) => ({
        id: idx,
        cx: getX(p.timeHours),
        cy: 36,
        r: 4.8,
        color: p.color,
      }));

    return { ticks: tickList, nowX: calculatedNowX, phaseDots: dots };
  }, [containerWidth, startHour, endHour, totalHours, currentHour, isDark, phases]);

  return (
    <View style={styles.container} onLayout={onLayout}>
      <View style={{ height: 80, width: '100%' }}>
        <Canvas style={StyleSheet.absoluteFill}>
          {ticks.map((t) => (
            <Line
              key={t.id}
              p1={t.p1}
              p2={t.p2}
              color={t.color}
              strokeWidth={t.strokeWidth}
              strokeCap="round"
            />
          ))}

          {phaseDots.map((dot) => (
            <Circle key={dot.id} cx={dot.cx} cy={dot.cy} r={dot.r} color={dot.color} />
          ))}

          <Line
            p1={vec(nowX, 22)}
            p2={vec(nowX, 66)}
            color={theme.primaryOlive}
            strokeWidth={1.8}
          />
        </Canvas>

        <View
          style={[
            styles.nowBadge,
            {
              left: Math.max(6, Math.min(containerWidth - 88, nowX - 38)),
              minWidth: 76,
              paddingHorizontal: 8,
              backgroundColor: theme.primaryOlive,
            },
          ]}
        >
          <Text style={[styles.nowText, { fontFamily: FONTS.urbanistBold }]}>
            Now · {timeStr}
          </Text>
        </View>
      </View>

      <View style={styles.axisLabelsRow}>
        <Text style={[styles.axisLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>06</Text>
        <Text style={[styles.axisLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>10</Text>
        <Text style={[styles.axisLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>14</Text>
        <Text style={[styles.axisLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>18</Text>
        <Text style={[styles.axisLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>22</Text>
      </View>

      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.indicators.peak }]} />
          <Text style={[styles.legendText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
            Peak
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.indicators.meal }]} />
          <Text style={[styles.legendText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
            Meal
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.indicators.slump }]} />
          <Text style={[styles.legendText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
            Slump
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: theme.indicators.caffeineCutoff }]} />
          <Text style={[styles.legendText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
            Caffeine cutoff
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingVertical: 4,
  },
  nowBadge: {
    position: 'absolute',
    top: 2,
    minWidth: 74,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  nowText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0A0B0D',
  },
  axisLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginTop: -8,
  },
  axisLabel: {
    fontSize: 11,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 12,
    flexWrap: 'wrap',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 12,
  },
});
