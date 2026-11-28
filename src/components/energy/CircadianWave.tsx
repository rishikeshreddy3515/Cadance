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
import { withAlpha } from '../../theme/tokens';
import { RoutineModel, BoostOption, DailyBiometrics } from '../../types/energy';
import {
  energy,
  normalizeRoutineProfile,
  sampleEnergyWavePoints,
} from '../../engine/circadianEngine';
import { decimalHourToTime, getDeviceTimezone, getLocalTimeParts } from '../../utils/timezone';
import type { AdaptiveEnergyProfile } from '../../engine/adaptiveEnergyEngine';

interface CircadianWaveProps {
  currentHour?: number;
  routine?: RoutineModel;
  boosts?: BoostOption[];
  biometrics?: DailyBiometrics | null;
  /** Learned on-device rhythm blended into the curve (optional). */
  adaptiveProfile?: AdaptiveEnergyProfile | null;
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
  adaptiveProfile = null,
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
      biometrics,
      adaptiveProfile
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
    const nowEval = energy(clampedH, activeRoutine, boosts, biometrics, adaptiveProfile);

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
    adaptiveProfile,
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
        color: withAlpha(theme.text, isMajor ? 0.6 : 0.18),
        strokeWidth: isMajor ? 1.5 : 1.0,
      });
    }
    return list;
  }, [usableW, pad, totalHours, startHour, theme.text, axisY]);

  return (
    <View style={[styles.container, { height }]} onLayout={onLayout}>
      <Canvas style={StyleSheet.absoluteFill}>
        {/* Shaded Column 1: Peak window */}
        <Rect
          x={peakLeft}
          y={18}
          width={peakWidth}
          height={axisY - 18}
          color={withAlpha(theme.accent, isDark ? 0.12 : 0.1)}
        />

        {/* Shaded Column 2: Slump window */}
        <Rect
          x={slumpLeft}
          y={18}
          width={slumpWidth}
          height={axisY - 18}
          color={withAlpha(theme.indicators.slump, isDark ? 0.1 : 0.12)}
        />

        {/* Wave Underfill Gradient */}
        <Path path={fillPath}>
          <LinearGradient
            start={vec(0, 26)}
            end={vec(0, axisY)}
            colors={[withAlpha(theme.accentGradient[1], isDark ? 0.3 : 0.2), withAlpha(theme.background, 0)]}
          />
        </Path>

        {/* Main curve: high energy reads ember, low energy reads rest-blue. */}
        <Path path={wavePath} style="stroke" strokeWidth={3} strokeCap="round">
          <LinearGradient
            start={vec(0, 26)}
            end={vec(0, axisY - 12)}
            colors={[theme.accentGradient[1], theme.accent, theme.phaseGradients.rest[0]]}
          />
        </Path>

        {/* Axis Baseline */}
        <Line
          p1={vec(pad, axisY)}
          p2={vec(width - pad, axisY)}
          color={withAlpha(theme.text, isDark ? 0.16 : 0.12)}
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
          color={theme.accent}
          strokeWidth={1.8}
        />

        {/* Circular Node on Curve */}
        <Circle
          cx={nowPoint.x}
          cy={nowPoint.y}
          r={11}
          color={withAlpha(theme.accent, 0.25)}
        />
        <Circle
          cx={nowPoint.x}
          cy={nowPoint.y}
          r={6.5}
          color={theme.accent}
        />
        <Circle
          cx={nowPoint.x}
          cy={nowPoint.y}
          r={3.2}
          color={theme.background}
        />
      </Canvas>

      {/* Floating 'Now' Badge */}
      <View
        style={[
          styles.nowBadge,
          {
            left: Math.max(pad, Math.min(width - pad - 86, nowPoint.x - 43)),
            backgroundColor: theme.accent,
          },
        ]}
      >
        <Text style={[styles.nowText, { color: theme.onAccent, fontFamily: FONTS.urbanistBold }]}>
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
  },
  nowText: {
    fontSize: 10.5,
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
