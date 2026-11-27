import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../../theme/typography';
import {
  combineHoursMinutes,
  splitDurationMinutes,
} from '../../utils/timePickerUtils';
import { SafeAreaProvider, useSafeInsets } from './SafeArea';

export interface DurationPickerProps {
  value: number;
  onChange: (minutes: number) => void;
  quickOptions?: number[];
}

const DEFAULT_QUICK_DURATIONS = [15, 30, 45, 60, 90];
const HOUR_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const MINUTE_OPTIONS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

export const DurationPicker: React.FC<DurationPickerProps> = ({
  value,
  onChange,
  quickOptions = DEFAULT_QUICK_DURATIONS,
}) => {
  const { theme, isDark } = useTheme();
  const [modalVisible, setModalVisible] = useState(false);
  const initialSplit = splitDurationMinutes(value);
  const [draftHours, setDraftHours] = useState(initialSplit.hours);
  const [draftMinutes, setDraftMinutes] = useState(
    Math.round(initialSplit.minutes / 5) * 5 >= 60 ? 55 : Math.round(initialSplit.minutes / 5) * 5
  );

  const isPresetMatch = quickOptions.includes(value);

  const openCustomPicker = () => {
    const split = splitDurationMinutes(value);
    const roundedMins = Math.min(55, Math.round(split.minutes / 5) * 5);
    setDraftHours(split.hours);
    setDraftMinutes(split.hours === 0 && roundedMins === 0 ? 15 : roundedMins);
    setModalVisible(true);
  };

  return (
    <View>
      <View style={styles.chipsRow}>
        {quickOptions.map((mins) => {
          const selected = value === mins;
          return (
            <TouchableOpacity
              key={mins}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${mins} minutes`}
              style={[
                styles.chip,
                {
                  backgroundColor: selected
                    ? theme.primaryOlive
                    : isDark
                      ? 'rgba(24, 30, 22, 0.8)'
                      : theme.primarySurface,
                  borderColor: selected ? theme.primaryOlive : theme.border,
                },
              ]}
              onPress={() => onChange(mins)}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.chipText,
                  TABULAR_NUMS_STYLE,
                  {
                    color: selected ? theme.onPrimaryOlive : theme.text,
                    fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                  },
                ]}
              >
                {mins}m
              </Text>
            </TouchableOpacity>
          );
        })}

        <TouchableOpacity
          accessibilityRole="radio"
          accessibilityState={{ selected: !isPresetMatch }}
          accessibilityLabel="Custom duration picker"
          style={[
            styles.chip,
            {
              backgroundColor: !isPresetMatch
                ? theme.primaryOlive
                : isDark
                  ? 'rgba(24, 30, 22, 0.8)'
                  : theme.primarySurface,
              borderColor: !isPresetMatch ? theme.primaryOlive : theme.border,
            },
          ]}
          onPress={openCustomPicker}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.chipText,
              TABULAR_NUMS_STYLE,
              {
                color: !isPresetMatch ? theme.onPrimaryOlive : theme.text,
                fontFamily: !isPresetMatch ? FONTS.urbanistBold : FONTS.urbanistMedium,
              },
            ]}
          >
            {!isPresetMatch ? `Custom (${value}m)` : 'Custom'}
          </Text>
        </TouchableOpacity>
      </View>

      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <SafeAreaProvider>
          <CustomDurationSheet
            hours={draftHours}
            minutes={draftMinutes}
            onSelectHours={(h) => {
              setDraftHours(h);
              if (h === 0 && draftMinutes === 0) setDraftMinutes(5);
            }}
            onSelectMinutes={(m) => {
              setDraftMinutes(m);
              if (draftHours === 0 && m === 0) setDraftMinutes(5);
            }}
            onCancel={() => setModalVisible(false)}
            onConfirm={() => {
              onChange(combineHoursMinutes(draftHours, draftMinutes));
              setModalVisible(false);
            }}
          />
        </SafeAreaProvider>
      </Modal>
    </View>
  );
};

const CustomDurationSheet: React.FC<{
  hours: number;
  minutes: number;
  onSelectHours: (h: number) => void;
  onSelectMinutes: (m: number) => void;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({ hours, minutes, onSelectHours, onSelectMinutes, onCancel, onConfirm }) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const totalMinutes = combineHoursMinutes(hours, minutes);

  return (
    <View style={styles.modalOverlay}>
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
        <View style={styles.sheetHeader}>
          <Text style={[styles.sheetTitle, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
            Custom duration
          </Text>
          <Text style={[styles.totalText, TABULAR_NUMS_STYLE, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
            {hours > 0 ? `${hours}h ` : ''}{minutes}m ({totalMinutes} min)
          </Text>
        </View>

        <View style={styles.columnsRow}>
          <View style={styles.column}>
            <Text style={[styles.colHeader, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              Hours
            </Text>
            <ScrollView style={styles.scrollList} showsVerticalScrollIndicator={false}>
              {HOUR_OPTIONS.map((h) => {
                const selected = hours === h;
                return (
                  <TouchableOpacity
                    key={h}
                    accessibilityRole="button"
                    accessibilityLabel={`${h} hours`}
                    onPress={() => onSelectHours(h)}
                    style={[
                      styles.pickerOption,
                      {
                        backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                        borderColor: selected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        TABULAR_NUMS_STYLE,
                        {
                          color: selected ? theme.onPrimaryOlive : theme.text,
                          fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                        },
                      ]}
                    >
                      {h} h
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.column}>
            <Text style={[styles.colHeader, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
              Minutes
            </Text>
            <ScrollView style={styles.scrollList} showsVerticalScrollIndicator={false}>
              {MINUTE_OPTIONS.map((m) => {
                const selected = minutes === m;
                return (
                  <TouchableOpacity
                    key={m}
                    accessibilityRole="button"
                    accessibilityLabel={`${m} minutes`}
                    onPress={() => onSelectMinutes(m)}
                    style={[
                      styles.pickerOption,
                      {
                        backgroundColor: selected ? theme.primaryOlive : theme.secondarySurface,
                        borderColor: selected ? theme.primaryOlive : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.pickerOptionText,
                        TABULAR_NUMS_STYLE,
                        {
                          color: selected ? theme.onPrimaryOlive : theme.text,
                          fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistMedium,
                        },
                      ]}
                    >
                      {String(m).padStart(2, '0')} m
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cancel custom duration"
            style={[styles.cancelBtn, { borderColor: theme.border, backgroundColor: theme.secondarySurface }]}
            onPress={onCancel}
          >
            <Text style={[styles.cancelBtnText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Cancel
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Confirm custom duration"
            style={[styles.confirmBtn, { backgroundColor: theme.primaryOlive }]}
            onPress={onConfirm}
          >
            <Text style={[styles.confirmBtnText, { color: theme.onPrimaryOlive, fontFamily: FONTS.urbanistBold }]}>
              Done
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: { fontSize: 13.5 },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sheetTitle: { fontSize: 18 },
  totalText: { fontSize: 15 },
  columnsRow: {
    flexDirection: 'row',
    gap: 12,
    height: 240,
  },
  column: { flex: 1 },
  colHeader: { fontSize: 12, marginBottom: 8, textAlign: 'center' },
  scrollList: { flex: 1 },
  pickerOption: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  pickerOptionText: { fontSize: 15 },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: 15 },
  confirmBtn: {
    flex: 1.4,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: { fontSize: 15, color: '#0A0B0D' },
});
