import React, { useState, useEffect } from 'react';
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
import { CircadianWave } from '../components/energy/CircadianWave';
import { RhythmSetupModal } from '../components/energy/RhythmSetupModal';
import { useEnergyStore } from '../store/useEnergyStore';
import { CadenceTabBar, NavTab } from '../navigation/CadenceTabBar';
import { getCircadianStatusBanner } from '../engine/circadianEngine';
import { getDeviceTimezone, getLocalTimeParts } from '../utils/timezone';

interface CircadianRhythmScreenProps {
  onBack?: () => void;
  onNavigateTab?: (tab: NavTab) => void;
  onLongPressAi?: () => void;
}

interface KeyWindowItem {
  id: string;
  dotColor: string;
  title: string;
  subtitle: string;
  timeRange: string;
}

export const CircadianRhythmScreen: React.FC<CircadianRhythmScreenProps> = ({
  onBack,
  onNavigateTab,
  onLongPressAi,
}) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const bottomPad = useTabBarBottomPadding();
  const {
    circadianPhaseSelector,
    activeRoutineAtom,
    selectedEnergyBoostOptionsAtom,
    dailyBiometrics,
  } = useEnergyStore();

  const [showRhythmSetup, setShowRhythmSetup] = useState(false);

  const [nowHour, setNowHour] = useState(() => {
    return getLocalTimeParts(new Date(), getDeviceTimezone()).decimalHour;
  });

  useEffect(() => {
    const updateTime = () => {
      setNowHour(getLocalTimeParts(new Date(), getDeviceTimezone()).decimalHour);
    };
    updateTime();
    const timer = setInterval(updateTime, 15000);
    return () => clearInterval(timer);
  }, []);

  const phases = circadianPhaseSelector();
  const statusBanner = getCircadianStatusBanner(
    nowHour,
    activeRoutineAtom,
    selectedEnergyBoostOptionsAtom,
    dailyBiometrics
  );

  const isMeasured = dailyBiometrics?.source === 'measured';
  const displayScore =
    isMeasured && typeof dailyBiometrics.readinessScore === 'number'
      ? dailyBiometrics.readinessScore
      : statusBanner.score;

  const wakeTime = (activeRoutineAtom?.wakeTime || activeRoutineAtom?.wake_time || '06:30').slice(0, 5);
  const windDownTime = (activeRoutineAtom?.windDownTime || activeRoutineAtom?.wind_down_time || '21:30').slice(0, 5);
  const caffeineTime = (activeRoutineAtom?.caffeineCutoff || activeRoutineAtom?.caffeine_cutoff || '14:00').slice(0, 5);
  const secondWindRange = `${phases.afternoonPeak.start}–${phases.afternoonPeak.end}`;
  const peakRange = `${phases.morningPeakFocus.start}–${phases.morningPeakFocus.end}`;
  const slumpRange = `${phases.postprandialDip.start}–${phases.postprandialDip.end}`;

  const keyWindows: KeyWindowItem[] = [
    {
      id: 'peak',
      dotColor: theme.indicators.peak,
      title: 'Peak focus',
      subtitle: 'Deep work, strategy',
      timeRange: peakRange,
    },
    {
      id: 'slump',
      dotColor: theme.indicators.slump,
      title: 'Energy slump',
      subtitle: 'Admin, rest, a short walk',
      timeRange: slumpRange,
    },
    {
      id: 'caffeine',
      dotColor: theme.indicators.caffeineCutoff,
      title: 'Caffeine cutoff',
      subtitle: 'Protects tonight’s sleep',
      timeRange: caffeineTime,
    },
    {
      id: 'second_wind',
      dotColor: theme.indicators.peak,
      title: 'Second wind',
      subtitle: 'Meetings, workout',
      timeRange: secondWindRange,
    },
    {
      id: 'wind_down',
      dotColor: theme.secondaryText,
      title: 'Wind-down',
      subtitle: 'Dim screens, no new tasks',
      timeRange: windDownTime,
    },
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        {/* Top Header Row */}
        <View style={styles.topNavRow}>
          <TouchableOpacity
            style={[
              styles.navCircleBtn,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <Text style={[styles.backArrow, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
              ←
            </Text>
          </TouchableOpacity>

          <Text style={[styles.navTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
            Circadian rhythm
          </Text>

          <TouchableOpacity
            style={[
              styles.navCircleBtn,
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
          {/* Status Hero Block */}
          <View
            style={[
              styles.heroBlock,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
          >
            <View style={styles.heroLeft}>
              <View style={styles.statusBadgeRow}>
                <View style={[styles.greenPulseDot, { backgroundColor: statusBanner.color }]} />
                <Text style={[styles.statusBadgeText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  {statusBanner.badge}
                </Text>
              </View>

              <Text style={[styles.statusSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                {statusBanner.sub}
              </Text>
            </View>

            <View style={styles.heroRightCol}>
              <TouchableOpacity
                style={[styles.gearBtn, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
                onPress={() => setShowRhythmSetup(true)}
                activeOpacity={0.8}
              >
                <Text style={styles.gearIcon}>⚙️</Text>
              </TouchableOpacity>

              <Text style={[styles.heroScore, { color: theme.text, fontFamily: FONTS.dotoBold }]}>
                {displayScore}
              </Text>
            </View>
          </View>

          {/* Wave Chart Card */}
          <View
            style={[
              styles.chartCard,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
          >
            <CircadianWave
              currentHour={nowHour}
              routine={activeRoutineAtom}
              boosts={selectedEnergyBoostOptionsAtom}
              biometrics={dailyBiometrics}
              height={190}
            />

            <View style={styles.boundaryPillRow}>
              <TouchableOpacity
                style={[
                  styles.boundaryPill,
                  { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                ]}
                onPress={() => setShowRhythmSetup(true)}
                activeOpacity={0.8}
              >
                <Text style={[styles.boundaryLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  Wake{' '}
                </Text>
                <Text style={[styles.boundaryTime, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {wakeTime}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.boundaryPill,
                  { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                ]}
                onPress={() => setShowRhythmSetup(true)}
                activeOpacity={0.8}
              >
                <Text style={[styles.boundaryLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                  Wind-down{' '}
                </Text>
                <Text style={[styles.boundaryTime, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                  {windDownTime}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Key Windows List Card */}
          <View
            style={[
              styles.windowsCard,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
          >
            <View style={styles.windowsCardHeader}>
              <Text style={[styles.windowsCardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                Key windows
              </Text>

              <TouchableOpacity onPress={() => setShowRhythmSetup(true)} activeOpacity={0.7}>
                <Text style={[styles.customizeLink, { color: theme.primaryOlive, fontFamily: FONTS.urbanistMedium }]}>
                  Customize
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.windowsList}>
              {keyWindows.map((item, index) => (
                <View
                  key={item.id}
                  style={[
                    styles.windowRow,
                    index < keyWindows.length - 1 && [
                      styles.windowRowBorder,
                      { borderBottomColor: theme.border },
                    ],
                  ]}
                >
                  <View style={styles.windowLeftCol}>
                    <View style={styles.windowTitleRow}>
                      <View style={[styles.windowDot, { backgroundColor: item.dotColor }]} />
                      <Text style={[styles.windowTitleText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                        {item.title}
                      </Text>
                    </View>
                    <Text style={[styles.windowSubtitleText, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                      {item.subtitle}
                    </Text>
                  </View>

                  <Text style={[styles.windowTimeText, TABULAR_NUMS_STYLE, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    {item.timeRange}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>

        <CadenceTabBar
          activeTab="Energy"
          onSelectTab={onNavigateTab || (() => {})}
          onLongPressAi={onLongPressAi}
        />
      </SafeAreaView>

      <RhythmSetupModal
        visible={showRhythmSetup}
        onClose={() => setShowRhythmSetup(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 10 : 0,
  },
  topNavRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
  },
  navCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backArrow: { fontSize: 16 },
  navTitle: { fontSize: 18 },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 110,
  },
  heroBlock: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  heroLeft: { flex: 1, marginRight: 12 },
  statusBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  greenPulseDot: { width: 8, height: 8, borderRadius: 4 },
  statusBadgeText: { fontSize: 18 },
  statusSubtitle: { fontSize: 13 },
  heroRightCol: { alignItems: 'flex-end', gap: 4 },
  gearBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  gearIcon: { fontSize: 14 },
  heroScore: { fontSize: 36 },
  chartCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingTop: 16,
    paddingBottom: 14,
    paddingHorizontal: 10,
    marginBottom: 12,
  },
  boundaryPillRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    marginTop: 14,
  },
  boundaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
  },
  boundaryLabel: { fontSize: 12 },
  boundaryTime: { fontSize: 13 },
  windowsCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  windowsCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  windowsCardTitle: { fontSize: 16 },
  customizeLink: { fontSize: 13 },
  windowsList: { gap: 2 },
  windowRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  windowRowBorder: { borderBottomWidth: 1 },
  windowLeftCol: { flex: 1, marginRight: 10 },
  windowTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  windowDot: { width: 8, height: 8, borderRadius: 4 },
  windowTitleText: { fontSize: 14 },
  windowSubtitleText: { fontSize: 11.5, marginLeft: 16 },
  windowTimeText: { fontSize: 12 },
});
