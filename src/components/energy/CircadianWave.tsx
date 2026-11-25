import React, { useMemo, useState, useEffect } from 'react';
import { View, Text, StyleSheet, LayoutChangeEvent } from 'react-native';
import {
  Canvas,
  Path,
  Skia,
  Line,
  Circle,
  Rect,
  vec,
  LinearGradient,
} from '@shopify/react-native-skia';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { RoutineModel, BoostOption, DailyBiometrics } from '../../types/energy';
import {
  energy,
  normalizeRoutineProfile,
  sampleEnergyWavePoints,
} from '../../engine/circadianEngine';
import { decimalHourToTime, getDeviceTimezone, getLocalTimeParts } from '../../utils/timezone';

interface CircadianWaveProps {
  currentHour?: number;
  routine?: RoutineModel;
  boosts?: BoostOption[];
  biometrics?: DailyBiometrics | null;
  height?: number;
}

const DEFAULT_FALLBACK_ROUTINE: RoutineModel = {
  id: 'routine-wave-default',
  wakeTime: '06:30',
  sleepTime: '22:30',
  chronotype: 'MODERATE',
};

export const CircadianWave: React.FC<CircadianWaveProps> = ({
  currentHour: propCurrentHour,
  routine,
  boosts = [],
  biometrics = null,
  height = 190,
}) => {
  const { theme, isDark } = useTheme();
  const [width, setWidth] = useState(340);

  const [liveClock, setLiveClock] = useState(() => {
    const parts = getLocalTimeParts(new Date(), getDeviceTimezone());
    return { hour: parts.decimalHour, timeStr: parts.hhmm };
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const parts = getLocalTimeParts(new Date(), getDeviceTimezone());
      setLiveClock({ hour: parts.decimalHour, timeStr: parts.hhmm });
    }, 15000);

    return () => clearInterval(timer);
  }, []);

  const activeHour = propCurrentHour !== undefined ? propCurrentHour : liveClock.hour;
  const displayTime = useMemo(() => {
    if (propCurrentHour !== undefined) {
      return decimalHourToTime(propCurrentHour);
    }
    return liveClock.timeStr;
  }, [propCurrentHour, liveClock.timeStr]);

  const startHour = 6;
  const endHour = 22;
  const totalHours = endHour - startHour;
  const pad = 16;
  const usableW = Math.max(width - pad * 2, 100);
  const axisY = height - 36;

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setWidth(w);
  };

  const activeRoutine = routine || DEFAULT_FALLBACK_ROUTINE;

  // Shaded peak and slump rectangles derived from the unified engine phases
  const { peakLeft, peakWidth, slumpLeft, slumpWidth } = useMemo(() => {
    const toX = (hour: number) => pad + ((hour - startHour) / totalHours) * usableW;
    const windows = normalizeRoutineProfile(activeRoutine);

    const clampStartEnd = (s: number, e: number) => {
      const sClamped = Math.max(startHour, Math.min(endHour, s));
      const eClamped = e >= s ? Math.max(sClamped, Math.min(endHour, e)) : endHour;
      const left = toX(sClamped);
      const wRect = Math.max(4, toX(eClamped) - left);
      return { left, wRect };
    };

    const pRect = clampStartEnd(windows.peakStart, windows.peakEnd);
    const sRect = clampStartEnd(windows.slumpStart, windows.slumpEnd);

    return {
      peakLeft: pRect.left,
      peakWidth: pRect.wRect,
      slumpLeft: sRect.left,
      slumpWidth: sRect.wRect,
    };
  }, [activeRoutine, startHour, endHour, totalHours, usableW, pad]);

  // Smooth Skia wave path evaluated directly from energy(t, profile)
  const { wavePath, fillPath, nowPoint } = useMemo(() => {
    const toX = (hour: number) => pad + ((hour - startHour) / totalHours) * usableW;
    const scoreToY = (score: number) => {
      const topMargin = 26;
      const bottomMargin = axisY - 12;
      const normalized = Math.max(0, Math.min(100, score)) / 100;
      return bottomMargin - normalized * (bottomMargin - topMargin);
    };

    const sampled = sampleEnergyWavePoints(
      activeRoutine,
      startHour,
      endHour,
      65,
      boosts,
      biometrics
    );

    const pts = sampled.map((pt) => ({
      x: toX(pt.hour),
      y: scoreToY(pt.score),
    }));

    let waveSvg = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const curr = pts[i];
      const next = pts[i + 1];
      const midX = (curr.x + next.x) / 2;
      waveSvg += ` C ${midX.toFixed(1)} ${curr.y.toFixed(1)}, ${midX.toFixed(1)} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
    }

    const fillSvg =
      `M ${pts[0].x.toFixed(1)} ${axisY.toFixed(1)} L ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} ` +
      waveSvg.replace(/^M\s+[\d.]+\s+[\d.]+\s*/, '') +
      ` L ${pts[pts.length - 1].x.toFixed(1)} ${axisY.toFixed(1)} Z`;

    const p = Skia.Path.MakeFromSVGString(waveSvg) || Skia.Path.Make();
    const fill = Skia.Path.MakeFromSVGString(fillSvg) || Skia.Path.Make();

    // Evaluate Now point directly using the exact same energy() function
    const clampedH = Math.max(startHour, Math.min(endHour, activeHour));
    const nowEval = energy(clampedH, activeRoutine, boosts, biometrics);

    return {
      wavePath: p,
      fillPath: fill,
      nowPoint: {
        x: toX(clampedH),
        y: scoreToY(nowEval.boostedScore),
      },
    };
  }, [
    activeRoutine,
    boosts,
    biometrics,
    usableW,
    pad,
    axisY,
    activeHour,
    startHour,
    endHour,
    totalHours,
  ]);

  // Compute ruler ticks
  const ticks = useMemo(() => {
    const toX = (hour: number) => pad + ((hour - startHour) / totalHours) * usableW;
    const list = [];
    const steps = totalHours * 2;
    for (let s = 0; s <= steps; s++) {
      const h = startHour + s * 0.5;
      const x = toX(h);
      const isMajor = s % 8 === 0;
      const isHalf = s % 2 === 0;

      const tickH = isMajor ? 14 : isHalf ? 9 : 5;
      list.push({
        id: s,
        p1: vec(x, axisY),
        p2: vec(x, axisY + tickH),
        color: isMajor
          ? isDark
            ? 'rgba(255, 255, 255, 0.7)'
            : 'rgba(0, 0, 0, 0.6)'
          : isDark
          ? 'rgba(255, 255, 255, 0.22)'
          : 'rgba(0, 0, 0, 0.15)',
        strokeWidth: isMajor ? 1.5 : 1.0,
      });
    }
    return list;
  }, [usableW, pad, totalHours, startHour, isDark, axisY]);

  return (
    <View style={[styles.container, { height }]} onLayout={onLayout}>
      <Canvas style={StyleSheet.absoluteFill}>
        {/* Shaded Column 1: Peak window */}
        <Rect
          x={peakLeft}
          y={18}
          width={peakWidth}
          height={axisY - 18}
          color={isDark ? 'rgba(42, 212, 240, 0.14)' : 'rgba(54, 126, 135, 0.14)'}
        />

        {/* Shaded Column 2: Slump window */}
        <Rect
          x={slumpLeft}
          y={18}
          width={slumpWidth}
          height={axisY - 18}
          color={isDark ? 'rgba(255, 197, 49, 0.12)' : 'rgba(200, 138, 43, 0.12)'}
        />

        {/* Wave Underfill Gradient */}
        <Path path={fillPath}>
          <LinearGradient
            start={vec(0, 26)}
            end={vec(0, axisY)}
            colors={[
              isDark ? 'rgba(42, 212, 240, 0.24)' : 'rgba(54, 126, 135, 0.18)',
              'transparent',
            ]}
          />
        </Path>

        {/* Main Circadian Wave Curve */}
        <Path
          path={wavePath}
          color={theme.indicators.peak}
          style="stroke"
          strokeWidth={2.8}
          strokeCap="round"
        />

        {/* Axis Baseline */}
        <Line
          p1={vec(pad, axisY)}
          p2={vec(width - pad, axisY)}
          color={isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.12)'}
          strokeWidth={1}
        />

        {/* Ticks */}
        {ticks.map((t) => (
          <Line
            key={t.id}
            p1={t.p1}
            p2={t.p2}
            color={t.color}
            strokeWidth={t.strokeWidth}
          />
        ))}

        {/* Now Vertical Pin Line */}
        <Line
          p1={vec(nowPoint.x, 16)}
          p2={vec(nowPoint.x, axisY)}
          color={theme.primaryOlive}
          strokeWidth={1.8}
        />

        {/* Circular Node on Curve */}
        <Circle
          cx={nowPoint.x}
          cy={nowPoint.y}
          r={11}
          color="rgba(197, 240, 102, 0.22)"
        />
        <Circle
          cx={nowPoint.x}
          cy={nowPoint.y}
          r={6.5}
          color="#C5F066"
        />
        <Circle
          cx={nowPoint.x}
          cy={nowPoint.y}
          r={3.2}
          color={isDark ? '#161C14' : '#FCFBF7'}
        />
      </Canvas>

      {/* Floating 'Now' Badge */}
      <View
        style={[
          styles.nowBadge,
          {
            left: Math.max(pad, Math.min(width - pad - 86, nowPoint.x - 43)),
            backgroundColor: '#C5F066',
          },
        ]}
      >
        <Text style={[styles.nowText, { fontFamily: FONTS.urbanistBold }]}>
          Now · {displayTime}
        </Text>
      </View>

      {/* Hour Labels */}
      <View style={[styles.labelsRow, { top: axisY + 16 }]}>
        <Text style={[styles.axisText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>06</Text>
        <Text style={[styles.axisText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>10</Text>
        <Text style={[styles.axisText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>14</Text>
        <Text style={[styles.axisText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>18</Text>
        <Text style={[styles.axisText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>22</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    width: '100%',
    position: 'relative',
  },
  nowBadge: {
    position: 'absolute',
    top: 0,
    paddingHorizontal: 10,
    height: 22,
    borderRadius: 11,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 10,
  },
  nowText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0A0B0D',
  },
  labelsRow: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  axisText: {
    fontSize: 11,
  },
});
