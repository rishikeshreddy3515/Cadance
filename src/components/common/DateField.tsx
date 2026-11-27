import React, { useState } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerChangeEvent,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useTheme } from '../../theme/useTheme';
import { FONTS, TABULAR_NUMS_STYLE } from '../../theme/typography';
import {
  formatDateForDisplay,
  formatDateToYYYYMMDD,
  parseYYYYMMDDToDate,
} from '../../utils/timePickerUtils';
import { SafeAreaProvider } from './SafeArea';

export interface DateFieldProps {
  label: string;
  value: string;
  onChange: (nextYYYYMMDD: string) => void;
  displayValue?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  error?: string | null;
  compact?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export const DateField: React.FC<DateFieldProps> = ({
  label,
  value,
  onChange,
  displayValue,
  minimumDate,
  maximumDate,
  error,
  compact = false,
  disabled = false,
  accessibilityLabel,
}) => {
  const { theme, isDark } = useTheme();
  const [iosPickerVisible, setIosPickerVisible] = useState(false);
  const [draftDate, setDraftDate] = useState<Date>(() => parseYYYYMMDDToDate(value));
  const [fallbackError, setFallbackError] = useState<string | null>(null);

  const formattedText = displayValue || formatDateForDisplay(value);

  const handlePress = () => {
    if (disabled) return;
    setFallbackError(null);
    const initialDate = parseYYYYMMDDToDate(value);

    if (Platform.OS === 'android') {
      try {
        DateTimePickerAndroid.open({
          mode: 'date',
          display: 'calendar',
          value: initialDate,
          minimumDate,
          maximumDate,
          onValueChange: (_event: DateTimePickerChangeEvent, selectedDate: Date) => {
            onChange(formatDateToYYYYMMDD(selectedDate));
          },
          onError: () => {
            setFallbackError('Calendar picker unavailable on this build.');
          },
        });
      } catch {
        setFallbackError('Calendar picker unavailable. Rebuild dev client to enable native dialog.');
      }
      return;
    }

    setDraftDate(initialDate);
    setIosPickerVisible(true);
  };

  const handleIosChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (selectedDate) {
      setDraftDate(selectedDate);
    }
  };

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || `${label}, ${formattedText}`}
        accessibilityHint="Opens calendar date picker"
        disabled={disabled}
        activeOpacity={0.8}
        onPress={handlePress}
        style={[
          styles.row,
          compact && styles.rowCompact,
          {
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : theme.secondarySurface,
            borderColor: error ? '#EF4444' : theme.border,
            opacity: disabled ? 0.55 : 1,
          },
        ]}
      >
        <Text
          style={[
            styles.label,
            compact && styles.labelCompact,
            { color: theme.text, fontFamily: FONTS.urbanistSemiBold },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>

        <View
          style={[
            styles.valuePill,
            {
              backgroundColor: theme.primarySurface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text
            style={[
              styles.valueText,
              TABULAR_NUMS_STYLE,
              { color: theme.text, fontFamily: FONTS.urbanistSemiBold },
            ]}
          >
            {formattedText}
          </Text>
        </View>
      </TouchableOpacity>

      {error || fallbackError ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.errorText, { fontFamily: FONTS.urbanistMedium }]}
        >
          {error || fallbackError}
        </Text>
      ) : null}

      {Platform.OS !== 'android' && (
        <Modal
          visible={iosPickerVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setIosPickerVisible(false)}
        >
          <SafeAreaProvider>
            <View style={styles.modalScrim}>
              <View
                style={[
                  styles.modalSheet,
                  { backgroundColor: theme.primarySurface, borderColor: theme.border },
                ]}
              >
                <View style={styles.modalHeader}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Cancel date selection"
                    onPress={() => setIosPickerVisible(false)}
                    style={styles.modalBtn}
                  >
                    <Text style={[styles.modalBtnText, { color: theme.secondaryText }]}>Cancel</Text>
                  </TouchableOpacity>
                  <Text style={[styles.modalTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    {label}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Confirm date selection"
                    onPress={() => {
                      onChange(formatDateToYYYYMMDD(draftDate));
                      setIosPickerVisible(false);
                    }}
                    style={styles.modalBtn}
                  >
                    <Text style={[styles.modalBtnText, { color: theme.primaryOlive, fontFamily: FONTS.urbanistBold }]}>
                      Done
                    </Text>
                  </TouchableOpacity>
                </View>

                <DateTimePicker
                  value={draftDate}
                  mode="date"
                  display="inline"
                  minimumDate={minimumDate}
                  maximumDate={maximumDate}
                  onChange={handleIosChange}
                  textColor={theme.text}
                />
              </View>
            </View>
          </SafeAreaProvider>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { width: '100%' },
  row: {
    minHeight: 52,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  rowCompact: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  label: { fontSize: 15, flex: 1 },
  labelCompact: { fontSize: 13.5 },
  valuePill: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
  },
  valueText: { fontSize: 14 },
  errorText: {
    color: '#F87171',
    fontSize: 12.5,
    marginTop: 6,
    paddingHorizontal: 4,
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
  },
  modalSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: { fontSize: 16 },
  modalBtn: { minHeight: 44, minWidth: 60, justifyContent: 'center', alignItems: 'center' },
  modalBtnText: { fontSize: 15 },
});
