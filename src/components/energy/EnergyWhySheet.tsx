import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { CircadianWave } from './CircadianWave';
import { SafeAreaProvider, useSafeInsets } from '../common/SafeArea';
import type { BoostOption, DailyBiometrics, RoutineModel } from '../../types/energy';
import {
  FULL_CONFIDENCE_SAMPLES,
  getAdaptiveLearningStatus,
  type AdaptiveEnergyProfile,
} from '../../engine/adaptiveEnergyEngine';

interface EnergyWhySheetProps {
  visible: boolean;
  onClose: () => void;
  currentHour: number;
  routine: RoutineModel;
  boosts: BoostOption[];
  biometrics: DailyBiometrics | null;
  adaptiveProfile?: AdaptiveEnergyProfile | null;
  explanation: string;
}

export const EnergyWhySheet: React.FC<EnergyWhySheetProps> = ({
  visible,
  onClose,
  currentHour,
  routine,
  boosts,
  biometrics,
  adaptiveProfile = null,
  explanation,
}) => {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        {visible ? (
          <EnergyWhySheetBody
            onClose={onClose}
            currentHour={currentHour}
            routine={routine}
            boosts={boosts}
            biometrics={biometrics}
            adaptiveProfile={adaptiveProfile}
            explanation={explanation}
          />
        ) : null}
      </SafeAreaProvider>
    </Modal>
  );
};

const EnergyWhySheetBody: React.FC<Omit<EnergyWhySheetProps, 'visible'>> = ({
  onClose,
  currentHour,
  routine,
  boosts,
  biometrics,
  adaptiveProfile = null,
  explanation,
}) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const learning = getAdaptiveLearningStatus(adaptiveProfile);
  const learningText =
    learning.mode === 'personalized'
      ? 'Personalized from your recent focus patterns'
      : learning.mode === 'learning'
        ? `Learning your rhythm (${learning.days}/${FULL_CONFIDENCE_SAMPLES} days)`
        : null;

  return (
    <View style={[styles.overlay, { paddingTop: Math.max(insets.top, 24) }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Close energy curve"
        style={StyleSheet.absoluteFill}
        activeOpacity={1}
        onPress={onClose}
      />

      <View
        style={[
          styles.sheetCard,
          {
            backgroundColor: isDark ? '#141A13' : '#FCFBF7',
            borderColor: theme.border,
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
            Your energy right now
          </Text>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Close energy curve"
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}
          >
            <X size={18} color={theme.text} strokeWidth={2.2} />
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.waveWrap,
            { backgroundColor: theme.primarySurface, borderColor: theme.border },
          ]}
        >
          <CircadianWave
            currentHour={currentHour}
            routine={routine}
            boosts={boosts}
            biometrics={biometrics}
            adaptiveProfile={adaptiveProfile}
            height={180}
          />
        </View>

        {learningText ? (
          <Text style={[styles.learningText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
            {learningText}
          </Text>
        ) : null}

        <Text style={[styles.reasonText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
          {explanation}
        </Text>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Got it"
          style={[styles.gotItBtn, { backgroundColor: theme.accent }]}
          onPress={onClose}
          activeOpacity={0.85}
        >
          <Text style={[styles.gotItText, { color: theme.onAccent, fontFamily: FONTS.urbanistBold }]}>
            Got it
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  sheetCard: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: { fontSize: 19 },
  closeBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveWrap: {
    borderRadius: 18,
    borderWidth: 1,
    paddingTop: 12,
    paddingBottom: 6,
    paddingHorizontal: 6,
    marginBottom: 14,
  },
  learningText: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: -6,
    marginBottom: 10,
  },
  reasonText: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 18,
  },
  gotItBtn: {
    minHeight: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gotItText: {
    fontSize: 16,
  },
});
