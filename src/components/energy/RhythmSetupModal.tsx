import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaProvider, useSafeInsets } from '../common/SafeArea';
import { TimeField } from '../common/TimeField';
import { useTheme } from '../../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../../theme/typography';
import { useEnergyStore } from '../../store/useEnergyStore';
import { Chronotype, RoutineModel } from '../../types/energy';
import { calculateCircadianPhases } from '../../engine/circadianEngine';
import { decimalHourToTime, timeToDecimalHour } from '../../utils/timezone';
import { computeSleepDurationHours } from '../../utils/routinePersistence';
import {
  formatTimeForDisplay,
  validateOvernightWindow,
  validateWakeAndBedtime,
} from '../../utils/timePickerUtils';

interface RhythmSetupModalProps {
  visible: boolean;
  onClose: () => void;
  onSaved?: (routine: RoutineModel) => void;
}

export const RhythmSetupModal: React.FC<RhythmSetupModalProps> = ({
  visible,
  onClose,
  onSaved,
}) => {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <SafeAreaProvider>
        {visible ? <RhythmSetupModalContent onClose={onClose} onSaved={onSaved} /> : null}
      </SafeAreaProvider>
    </Modal>
  );
};

const RhythmSetupModalContent: React.FC<{
  onClose: () => void;
  onSaved?: (routine: RoutineModel) => void;
}> = ({ onClose, onSaved }) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const { activeRoutineAtom, setActiveRoutine } = useEnergyStore();

  const initialPhases = calculateCircadianPhases(activeRoutineAtom);
  const [wakeTime, setWakeTime] = useState((activeRoutineAtom?.wakeTime || '06:30').slice(0, 5));
  const [sleepTime, setSleepTime] = useState((activeRoutineAtom?.sleepTime || '22:30').slice(0, 5));
  const [chronotype, setChronotype] = useState<Chronotype>(activeRoutineAtom?.chronotype || 'MODERATE');
  const [peakStart, setPeakStart] = useState(
    (activeRoutineAtom?.peakStart || initialPhases.morningPeakFocus.start).slice(0, 5)
  );
  const [peakEnd, setPeakEnd] = useState(
    (activeRoutineAtom?.peakEnd || initialPhases.morningPeakFocus.end).slice(0, 5)
  );
  const [slumpStart, setSlumpStart] = useState(
    (activeRoutineAtom?.slumpStart || initialPhases.postprandialDip.start).slice(0, 5)
  );
  const [slumpEnd, setSlumpEnd] = useState(
    (activeRoutineAtom?.slumpEnd || initialPhases.postprandialDip.end).slice(0, 5)
  );
  const [secondWindStart, setSecondWindStart] = useState(
    (activeRoutineAtom?.secondWindStart || initialPhases.afternoonPeak.start).slice(0, 5)
  );
  const [secondWindEnd, setSecondWindEnd] = useState(
    (activeRoutineAtom?.secondWindEnd || initialPhases.afternoonPeak.end).slice(0, 5)
  );
  const [caffeineCutoff, setCaffeineCutoff] = useState(
    (activeRoutineAtom?.caffeineCutoff || '14:00').slice(0, 5)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const sleepValidation = validateWakeAndBedtime(wakeTime, sleepTime);
  const peakValidation = validateOvernightWindow(peakStart, peakEnd);
  const slumpValidation = validateOvernightWindow(slumpStart, slumpEnd);
  const secondWindValidation = validateOvernightWindow(secondWindStart, secondWindEnd);

  const syncDerivedDefaults = (nextWake: string, nextSleep: string, nextChrono: Chronotype) => {
    const derived = calculateCircadianPhases({
      id: activeRoutineAtom?.id || 'routine-preview',
      wakeTime: nextWake,
      sleepTime: nextSleep,
      chronotype: nextChrono,
    });
    setPeakStart(derived.morningPeakFocus.start);
    setPeakEnd(derived.morningPeakFocus.end);
    setSlumpStart(derived.postprandialDip.start);
    setSlumpEnd(derived.postprandialDip.end);
    setSecondWindStart(derived.afternoonPeak.start);
    setSecondWindEnd(derived.afternoonPeak.end);
  };

  const chronotypes: { key: Chronotype; icon: string; title: string; desc: string; peak: string }[] = [
    {
      key: 'EARLY_BIRD',
      icon: '🌅',
      title: 'Morning Lark',
      desc: 'Wake up naturally early; peak mental focus happens 2–4 hours after sunrise.',
      peak: `${formatTimeForDisplay('08:30')} – ${formatTimeForDisplay('11:00')}`,
    },
    {
      key: 'MODERATE',
      icon: '☀️',
      title: 'Intermediate',
      desc: 'Standard balanced diurnal cycle; peak mental focus mid-morning into midday.',
      peak: `${formatTimeForDisplay('09:00')} – ${formatTimeForDisplay('12:00')}`,
    },
    {
      key: 'NIGHT_OWL',
      icon: '🌙',
      title: 'Night Owl',
      desc: 'Later rise & sleep times; second wind and primary focus surge in afternoon/evening.',
      peak: `${formatTimeForDisplay('13:00')} – ${formatTimeForDisplay('17:00')}`,
    },
  ];

  const handleSave = async () => {
    if (!sleepValidation.valid) {
      setSaveError(sleepValidation.error || 'Check your wake time and bedtime.');
      return;
    }
    if (!peakValidation.valid) {
      setSaveError(`Peak focus window: ${peakValidation.error}`);
      return;
    }
    if (!slumpValidation.valid) {
      setSaveError(`Energy slump window: ${slumpValidation.error}`);
      return;
    }
    if (!secondWindValidation.valid) {
      setSaveError(`Second wind window: ${secondWindValidation.error}`);
      return;
    }

    setIsSaving(true);

    const sleepH = timeToDecimalHour(sleepTime);
    const targetSleep = computeSleepDurationHours(wakeTime, sleepTime);
    const windDownStr = decimalHourToTime(sleepH - 1.0);

    const newRoutine: RoutineModel = {
      ...activeRoutineAtom,
      name: 'Personalized Circadian Routine',
      wakeTime,
      wake_time: `${wakeTime}:00`,
      sleepTime,
      sleep_time: `${sleepTime}:00`,
      windDownTime: windDownStr,
      wind_down_time: `${windDownStr}:00`,
      peakStart,
      peak_start: `${peakStart}:00`,
      peakEnd,
      peak_end: `${peakEnd}:00`,
      slumpStart,
      slump_start: `${slumpStart}:00`,
      slumpEnd,
      slump_end: `${slumpEnd}:00`,
      targetSleepHours: targetSleep,
      chronotype,
      caffeineCutoff,
      caffeine_cutoff: `${caffeineCutoff}:00`,
      secondWindStart,
      second_wind_start: `${secondWindStart}:00`,
      secondWindEnd,
      second_wind_end: `${secondWindEnd}:00`,
      selected_boosters: activeRoutineAtom?.selected_boosters || ['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
      isDefault: false,
      updatedAt: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    setSaveError(null);
    try {
      await setActiveRoutine(newRoutine);
      onSaved?.(newRoutine);
      onClose();
    } catch (err: any) {
      setSaveError(err?.message || 'Unable to save circadian routine right now.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={[styles.modalOverlay, { paddingTop: Math.max(insets.top, 28) }]}>
      <View style={styles.safeArea}>
        <View
          style={[
            styles.modalCard,
            {
              backgroundColor: isDark ? '#141A13' : '#FCFBF7',
              borderColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 20),
            },
          ]}
        >
          <View style={styles.headerRow}>
            <View>
              <Text style={[styles.badgeText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                CIRCADIAN PERSONALIZATION
              </Text>
              <Text style={[styles.modalTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                Your Sleeping Habits & Routine
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.closeBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
              onPress={onClose}
              activeOpacity={0.8}
            >
              <Text style={[styles.closeIcon, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            <Text style={[styles.introText, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
              CADENCE uses your natural biological rhythm to schedule deep work in peak cognitive windows and administrative work in energy dips.
            </Text>

            <View style={styles.questionSection}>
              <Text style={[styles.questionLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                1. Wake time & bedtime
              </Text>
              <View style={{ gap: 10 }}>
                <TimeField
                  label="Wake time"
                  value={wakeTime}
                  onChange={(val) => {
                    setWakeTime(val);
                    syncDerivedDefaults(val, sleepTime, chronotype);
                    if (saveError) setSaveError(null);
                  }}
                />
                <TimeField
                  label="Bedtime"
                  value={sleepTime}
                  onChange={(val) => {
                    setSleepTime(val);
                    syncDerivedDefaults(wakeTime, val, chronotype);
                    if (saveError) setSaveError(null);
                  }}
                  hint={
                    sleepValidation.valid
                      ? `${sleepValidation.sleepHours}h sleep${sleepValidation.crossesMidnight ? ' · past midnight' : ''}`
                      : undefined
                  }
                  error={sleepValidation.valid ? null : sleepValidation.error}
                />
              </View>
            </View>

            <View style={styles.questionSection}>
              <Text style={[styles.questionLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                2. What is your natural rhythm type?
              </Text>

              {chronotypes.map((item) => {
                const isSelected = chronotype === item.key;
                return (
                  <TouchableOpacity
                    key={item.key}
                    style={[
                      styles.chronotypeCard,
                      {
                        backgroundColor: isSelected
                          ? isDark
                            ? 'rgba(42, 212, 240, 0.12)'
                            : 'rgba(54, 126, 135, 0.12)'
                          : isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : '#F2EFE9',
                        borderColor: isSelected ? theme.indicators.peak : theme.border,
                        borderWidth: isSelected ? 1.8 : 1,
                      },
                    ]}
                    onPress={() => {
                      setChronotype(item.key);
                      syncDerivedDefaults(wakeTime, sleepTime, item.key);
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={styles.chronotypeHeader}>
                      <Text style={{ fontSize: 20, marginRight: 8 }}>{item.icon}</Text>
                      <Text style={[styles.chronoTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                        {item.title}
                      </Text>
                      <View style={[styles.peakBadge, { backgroundColor: isDark ? 'rgba(0,0,0,0.4)' : '#E0DCD3' }]}>
                        <Text style={[styles.peakBadgeText, TABULAR_NUMS_STYLE, { color: theme.indicators.peak, fontFamily: FONTS.urbanistBold }]}>
                          {item.peak}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.chronoDesc, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                      {item.desc}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.questionSection}>
              <Text style={[styles.questionLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                3. Key daily windows (tap to adjust)
              </Text>
              <View style={{ gap: 12 }}>
                <View>
                  <Text style={[styles.chronoDesc, { color: theme.secondaryText, marginBottom: 6, fontFamily: FONTS.urbanistSemiBold }]}>
                    Peak focus
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <TimeField
                        compact
                        label="Start"
                        value={peakStart}
                        accentColor={theme.indicators.peak}
                        onChange={(v) => {
                          setPeakStart(v);
                          if (saveError) setSaveError(null);
                        }}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TimeField
                        compact
                        label="End"
                        value={peakEnd}
                        accentColor={theme.indicators.peak}
                        onChange={(v) => {
                          setPeakEnd(v);
                          if (saveError) setSaveError(null);
                        }}
                      />
                    </View>
                  </View>
                  {!peakValidation.valid && peakValidation.error ? (
                    <Text style={{ color: '#F87171', fontSize: 12, marginTop: 4 }}>{peakValidation.error}</Text>
                  ) : null}
                </View>

                <View>
                  <Text style={[styles.chronoDesc, { color: theme.secondaryText, marginBottom: 6, fontFamily: FONTS.urbanistSemiBold }]}>
                    Afternoon energy dip
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <TimeField
                        compact
                        label="Start"
                        value={slumpStart}
                        accentColor={theme.indicators.slump}
                        onChange={(v) => {
                          setSlumpStart(v);
                          if (saveError) setSaveError(null);
                        }}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TimeField
                        compact
                        label="End"
                        value={slumpEnd}
                        accentColor={theme.indicators.slump}
                        onChange={(v) => {
                          setSlumpEnd(v);
                          if (saveError) setSaveError(null);
                        }}
                      />
                    </View>
                  </View>
                  {!slumpValidation.valid && slumpValidation.error ? (
                    <Text style={{ color: '#F87171', fontSize: 12, marginTop: 4 }}>{slumpValidation.error}</Text>
                  ) : null}
                </View>

                <View>
                  <Text style={[styles.chronoDesc, { color: theme.secondaryText, marginBottom: 6, fontFamily: FONTS.urbanistSemiBold }]}>
                    Evening second boost
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <TimeField
                        compact
                        label="Start"
                        value={secondWindStart}
                        accentColor="#34D399"
                        onChange={(v) => {
                          setSecondWindStart(v);
                          if (saveError) setSaveError(null);
                        }}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <TimeField
                        compact
                        label="End"
                        value={secondWindEnd}
                        accentColor="#34D399"
                        onChange={(v) => {
                          setSecondWindEnd(v);
                          if (saveError) setSaveError(null);
                        }}
                      />
                    </View>
                  </View>
                  {!secondWindValidation.valid && secondWindValidation.error ? (
                    <Text style={{ color: '#F87171', fontSize: 12, marginTop: 4 }}>{secondWindValidation.error}</Text>
                  ) : null}
                </View>

                <TimeField
                  label="Caffeine cutoff"
                  value={caffeineCutoff}
                  accentColor={theme.indicators.caffeineCutoff}
                  onChange={(v) => {
                    setCaffeineCutoff(v);
                    if (saveError) setSaveError(null);
                  }}
                />
              </View>
            </View>
          </ScrollView>

          <View style={styles.footerRow}>
            {saveError ? (
              <View
                accessibilityLiveRegion="polite"
                style={{
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  marginBottom: 10,
                  borderWidth: 1,
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                }}
              >
                <Text
                  style={{
                    color: '#F87171',
                    fontSize: 12,
                    fontFamily: FONTS.urbanistMedium,
                  }}
                >
                  {saveError}
                </Text>
              </View>
            ) : null}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Save personalized rhythm"
              style={[styles.saveBtn, { backgroundColor: theme.primaryOlive }]}
              onPress={handleSave}
              disabled={isSaving}
              activeOpacity={0.85}
            >
              {isSaving ? (
                <ActivityIndicator color="#0D130C" />
              ) : (
                <Text style={[styles.saveBtnText, { fontFamily: FONTS.urbanistBold }]}>
                  Save Personalized Rhythm
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.72)' },
  safeArea: { maxHeight: '92%' },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 24,
    height: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  badgeText: { fontSize: 11, letterSpacing: 1.2, marginBottom: 4 },
  modalTitle: { fontSize: 20 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: { fontSize: 13 },
  scrollContent: { paddingBottom: 20 },
  introText: { fontSize: 13, lineHeight: 18, marginBottom: 16 },
  questionSection: { marginBottom: 20 },
  questionLabel: { fontSize: 14, marginBottom: 10 },
  chipsRow: { gap: 8, paddingVertical: 2 },
  timeChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, borderWidth: 1 },
  timeChipText: { fontSize: 13 },
  chronotypeCard: { borderRadius: 16, padding: 14, marginBottom: 10 },
  chronotypeHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  chronoTitle: { fontSize: 15, flex: 1 },
  peakBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  peakBadgeText: { fontSize: 11 },
  chronoDesc: { fontSize: 12, lineHeight: 16 },
  optionsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
  optionPillText: { fontSize: 12.5 },
  footerRow: { paddingTop: 12, borderTopWidth: 1, borderTopColor: 'rgba(255, 255, 255, 0.08)' },
  saveBtn: {
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  saveBtnText: { fontSize: 16, color: '#0D130C' },
});
