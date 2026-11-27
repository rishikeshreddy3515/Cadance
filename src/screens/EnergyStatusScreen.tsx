import React, { useEffect, useState, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  Platform,
} from 'react-native';
import { SafeAreaView, useTabBarBottomPadding } from '../components/common/SafeArea';
import { useTheme } from '../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../theme/typography';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { TickGauge } from '../components/common/TickGauge';
import { useEnergyStore } from '../store/useEnergyStore';
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import {
  getDeviceTimezone,
  getLocalTimeParts,
  parseHHMM,
} from '../utils/timezone';
import { getHealthConnectStatus, healthConnectService, HealthConnectStatusDetail } from '../services/healthConnect';
import { computeClampedBiometricAdjustment } from '../utils/biometricAdjustment';

interface EnergyStatusScreenProps {
  onOpenCircadianRhythm?: () => void;
  onNavigateTab?: (tab: NavTab) => void;
  onLongPressAi?: () => void;
}

export const EnergyStatusScreen: React.FC<EnergyStatusScreenProps> = ({
  onOpenCircadianRhythm,
  onNavigateTab,
  onLongPressAi,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const bottomPad = useTabBarBottomPadding();
  const {
    currentEnergyScoreSelector,
    circadianPhaseSelector,
    dailyBiometrics,
    activeRoutineAtom,
  } = useEnergyStore();

  const scoreInfo = currentEnergyScoreSelector();
  const phases = circadianPhaseSelector();

  const [nowParts, setNowParts] = useState(() =>
    getLocalTimeParts(new Date(), getDeviceTimezone())
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setNowParts(getLocalTimeParts(new Date(), getDeviceTimezone()));
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const isMeasured = dailyBiometrics?.source === 'measured';
  const sleepHours = isMeasured ? dailyBiometrics.sleepHours : null;
  const hrvValue = isMeasured ? dailyBiometrics.hrvMs : null;
  const restingHrValue = isMeasured ? dailyBiometrics.restingHrBpm : null;
  const readinessValue =
    isMeasured && typeof dailyBiometrics.readinessScore === 'number'
      ? dailyBiometrics.readinessScore
      : scoreInfo.score;

  const sleepH = sleepHours !== null ? Math.floor(sleepHours) : null;
  const sleepM =
    sleepHours !== null && sleepH !== null ? Math.round((sleepHours - sleepH) * 60) : null;

  const caffeineTime = (
    activeRoutineAtom?.caffeineCutoff ||
    activeRoutineAtom?.caffeine_cutoff ||
    '14:00'
  ).substring(0, 5);
  const windDownTime = (
    activeRoutineAtom?.windDownTime ||
    activeRoutineAtom?.wind_down_time ||
    '21:30'
  ).substring(0, 5);
  const peakStart = phases?.morningPeakFocus?.start || '08:30';
  const peakEnd = phases?.morningPeakFocus?.end || '11:00';

  const caffeineCountdown = useMemo(() => {
    const cutoff = parseHHMM(caffeineTime, '14:00');
    const cutoffMin = cutoff.hour * 60 + cutoff.minute;
    const diff = cutoffMin - nowParts.minutesFromMidnight;
    if (diff <= 0) {
      return { passed: true, hours: 0, mins: 0 };
    }
    return {
      passed: false,
      hours: Math.floor(diff / 60),
      mins: diff % 60,
    };
  }, [caffeineTime, nowParts.minutesFromMidnight]);

  const [hcDetail, setHcDetail] = useState<HealthConnectStatusDetail>(() => getHealthConnectStatus());
  const bioAdjustment = useMemo(
    () => computeClampedBiometricAdjustment(dailyBiometrics),
    [dailyBiometrics]
  );

  useEffect(() => {
    let active = true;
    healthConnectService.checkAvailability().then((res) => {
      if (active) setHcDetail(res);
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Header */}
        <View style={styles.topHeader}>
          <View style={styles.topHeaderSide} />
          <Text style={[styles.screenHeaderTitle, { color: theme.text, fontFamily: FONTS.urbanistRegular }]}>
            Energy
          </Text>
          <TouchableOpacity
            style={[
              styles.themeToggleBtn,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={toggleTheme}
            activeOpacity={0.8}
          >
            <Text style={{ fontSize: 16 }}>{isDark ? '🌙' : '☀️'}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Sub-header row */}
          <View style={styles.subHeaderRow}>
            <Text style={[styles.sectionHeading, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Energy status
            </Text>
            <Text style={[styles.nowText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
              Now <Text style={[TABULAR_NUMS_STYLE, { fontFamily: FONTS.urbanistBold, color: theme.text }]}>{nowParts.hhmm}</Text>
            </Text>
          </View>

          {/* Top Status Pill */}
          <TouchableOpacity
            style={[
              styles.statusPill,
              {
                backgroundColor: theme.tints.tealTint.bg,
                borderColor: isDark ? 'rgba(149, 201, 209, 0.25)' : 'rgba(33, 83, 89, 0.15)',
              },
            ]}
            onPress={onOpenCircadianRhythm}
            activeOpacity={0.82}
          >
            <View style={[styles.tealPillDot, { backgroundColor: theme.indicators.peak }]} />
            <Text style={[styles.pillTitle, { color: theme.tints.tealTint.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Peak{' '}
            </Text>
            <Text style={[styles.pillTime, TABULAR_NUMS_STYLE, { color: theme.tints.tealTint.text, fontFamily: FONTS.urbanistBold }]}>
              {peakStart} – {peakEnd}
            </Text>
            <Text style={[styles.pillArrow, { color: theme.tints.tealTint.text, fontFamily: FONTS.urbanistBold }]}>
              {' '}→
            </Text>
          </TouchableOpacity>

          {/* Center Radial Tick-Ring Gauge Section */}
          <TouchableOpacity
            style={styles.centerGaugeBlock}
            onPress={onOpenCircadianRhythm}
            activeOpacity={0.9}
          >
            <View style={styles.gaugeWithFlanksRow}>
              {/* Left Flank: Sleep */}
              <View style={styles.flankColumn}>
                <Text style={[styles.flankLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  Sleep
                </Text>
                {sleepH !== null && sleepM !== null ? (
                  <Text style={[styles.flankValue, TABULAR_NUMS_STYLE, { color: theme.text }]}>
                    <Text style={{ fontFamily: FONTS.urbanistBold }}>{sleepH}</Text>
                    <Text style={{ fontFamily: FONTS.urbanistMedium }}>h </Text>
                    <Text style={{ fontFamily: FONTS.urbanistBold }}>{String(sleepM).padStart(2, '0')}</Text>
                  </Text>
                ) : (
                  <Text style={[styles.flankValue, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistBold }]}>
                    --
                  </Text>
                )}
              </View>

              {/* Center 240x240 Ring */}
              <View style={styles.ringContainer}>
                <TickGauge
                  percentage={readinessValue}
                  size={240}
                  totalTicks={48}
                  needleColor={theme.primaryOlive}
                />
                <View style={styles.ringCenterContent} pointerEvents="none">
                  <Text style={[styles.centerMetricValue, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                    {readinessValue}
                  </Text>
                  <Text style={[styles.centerMetricLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                    {isMeasured ? 'Readiness' : 'Energy est.'}
                  </Text>
                </View>
              </View>

              {/* Right Flank: HRV */}
              <View style={styles.flankColumn}>
                <Text style={[styles.flankLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  HRV
                </Text>
                {hrvValue !== null ? (
                  <Text style={[styles.flankValue, TABULAR_NUMS_STYLE, { color: theme.text }]}>
                    <Text style={{ fontFamily: FONTS.urbanistBold }}>{hrvValue}</Text>
                    <Text style={{ fontFamily: FONTS.urbanistMedium }}> ms</Text>
                  </Text>
                ) : (
                  <Text style={[styles.flankValue, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistBold }]}>
                    --
                  </Text>
                )}
              </View>
            </View>

            {/* Biometric explanation when active, or honest unavailable notice */}
            {isMeasured && bioAdjustment.explanation ? (
              <View
                style={[
                  styles.biometricNoticePill,
                  { backgroundColor: theme.secondarySurface, borderColor: theme.primaryOlive },
                ]}
              >
                <Text style={[styles.biometricNoticeText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                  {bioAdjustment.explanation}
                </Text>
              </View>
            ) : !isMeasured ? (
              <TouchableOpacity
                disabled={hcDetail.state !== 'missing_app' && hcDetail.state !== 'needs_update'}
                onPress={() => {
                  void healthConnectService.openInstallOrUpdatePlayStore();
                }}
                activeOpacity={0.8}
                style={[
                  styles.biometricNoticePill,
                  { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.biometricNoticeText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  {hcDetail.available
                    ? 'Sync Health Connect for wearable telemetry · Showing rhythm model'
                    : hcDetail.state === 'missing_app' || hcDetail.state === 'needs_update'
                      ? `${hcDetail.reason} Tap to install/update Health Connect.`
                      : 'Using rhythm model · Biometrics require Android dev build'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Sub-Ring Timestamps: Live Now and Wind-down */}
            <View style={styles.subRingTimeRow}>
              <View
                style={[
                  styles.subTimePill,
                  { backgroundColor: theme.primarySurface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.subTimeLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  Now{' '}
                </Text>
                <Text style={[styles.subTimeValue, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {nowParts.hhmm}
                </Text>
              </View>

              <View
                style={[
                  styles.subTimePill,
                  { backgroundColor: theme.primarySurface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.subTimeLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  Wind-down{' '}
                </Text>
                <Text style={[styles.subTimeValue, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {windDownTime}
                </Text>
              </View>
            </View>
          </TouchableOpacity>

          {/* Bottom Metric Cards */}
          <View style={styles.bottomCardsContainer}>
            {/* Card 1: Resting HR (Honest state) */}
            <View
              style={[
                styles.metricCard,
                {
                  backgroundColor: theme.secondarySurface,
                  borderColor: theme.border,
                },
              ]}
            >
              <View style={styles.metricCardHeader}>
                <Text style={[styles.metricCardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Resting HR
                </Text>
                {restingHrValue !== null ? (
                  <Text style={[styles.metricCardVal, TABULAR_NUMS_STYLE, { color: theme.text }]}>
                    <Text style={{ fontFamily: FONTS.urbanistBold, fontSize: 20 }}>{restingHrValue}</Text>
                    <Text style={{ fontFamily: FONTS.urbanistMedium, fontSize: 14 }}> bpm</Text>
                  </Text>
                ) : (
                  <Text style={[styles.metricCardVal, TABULAR_NUMS_STYLE, { color: theme.secondaryText, fontFamily: FONTS.urbanistBold, fontSize: 18 }]}>
                    -- bpm
                  </Text>
                )}
              </View>
              <Text style={[styles.metricCardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                {restingHrValue !== null
                  ? 'Measured from Health Connect'
                  : dailyBiometrics?.statusReason || 'No heart rate sensor connected'}
              </Text>
            </View>

            {/* Card 2: Caffeine Cutoff (Live Countdown) */}
            <View
              style={[
                styles.metricCard,
                {
                  backgroundColor: theme.tints.peachTint.bg,
                  borderColor: isDark ? 'rgba(235, 177, 149, 0.2)' : 'rgba(110, 62, 44, 0.15)',
                },
              ]}
            >
              <View style={styles.metricCardHeader}>
                <Text
                  style={[
                    styles.metricCardTitle,
                    {
                      color: theme.tints.peachTint.text,
                      fontFamily: FONTS.urbanistSemiBold,
                    },
                  ]}
                >
                  Caffeine cutoff
                </Text>
                <Text
                  style={[
                    styles.metricCardVal,
                    TABULAR_NUMS_STYLE,
                    {
                      color: theme.tints.peachTint.text,
                      fontFamily: FONTS.urbanistBold,
                      fontSize: 20,
                    },
                  ]}
                >
                  {caffeineTime}
                </Text>
              </View>
              <Text
                style={[
                  styles.metricCardSubtitle,
                  TABULAR_NUMS_STYLE,
                  {
                    color: isDark ? 'rgba(235, 177, 149, 0.85)' : 'rgba(110, 62, 44, 0.85)',
                    fontFamily: FONTS.urbanistRegular,
                  },
                ]}
              >
                {caffeineCountdown.passed ? (
                  'Cutoff passed · Switch to decaf/water'
                ) : (
                  <>
                    in <Text style={{ fontFamily: FONTS.urbanistBold }}>{caffeineCountdown.hours}</Text>h{' '}
                    <Text style={{ fontFamily: FONTS.urbanistBold }}>{caffeineCountdown.mins}</Text>m
                  </>
                )}
              </Text>
            </View>

            {/* Tap to inspect interactive circadian curve */}
            <TouchableOpacity
              style={[
                styles.metricCard,
                { backgroundColor: theme.primarySurface, borderColor: theme.border },
              ]}
              onPress={onOpenCircadianRhythm}
              activeOpacity={0.8}
            >
              <View style={styles.metricCardHeader}>
                <Text style={[styles.metricCardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  24h Circadian Curve
                </Text>
                <Text style={{ color: theme.primaryOlive, fontFamily: FONTS.urbanistBold, fontSize: 14 }}>
                  Explore →
                </Text>
              </View>
              <Text style={[styles.metricCardSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                View key focus, slump & wind-down windows
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        <CadenceTabBar
          activeTab="Energy"
          onSelectTab={onNavigateTab || (() => {})}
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
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 6,
  },
  topHeaderSide: { width: 40 },
  screenHeaderTitle: { fontSize: 18 },
  themeToggleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 110,
  },
  subHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionHeading: { fontSize: 16 },
  nowText: { fontSize: 13 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 20,
  },
  tealPillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  pillTitle: { fontSize: 14 },
  pillTime: { fontSize: 14 },
  pillArrow: { fontSize: 14 },
  centerGaugeBlock: {
    alignItems: 'center',
    marginBottom: 24,
  },
  gaugeWithFlanksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 6,
  },
  flankColumn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 64,
  },
  flankLabel: { fontSize: 12, marginBottom: 4 },
  flankValue: { fontSize: 16 },
  ringContainer: {
    width: 240,
    height: 240,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenterContent: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerMetricValue: { fontSize: 60, lineHeight: 64 },
  centerMetricLabel: { fontSize: 13, marginTop: 2 },
  biometricNoticePill: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  biometricNoticeText: {
    fontSize: 11,
    textAlign: 'center',
  },
  subRingTimeRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  subTimePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
  },
  subTimeLabel: { fontSize: 12 },
  subTimeValue: { fontSize: 12 },
  bottomCardsContainer: { gap: 12 },
  metricCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  metricCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  metricCardTitle: { fontSize: 16 },
  metricCardVal: { fontSize: 16 },
  metricCardSubtitle: { fontSize: 13 },
});
