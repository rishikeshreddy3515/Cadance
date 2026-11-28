import React from 'react';
import { StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { TOUCH_TARGET } from '../../theme/tokens';

interface ChipProps {
  label: string;
  /** Selectable chips are 48dp tall pills; tags (no onPress) are compact labels. */
  onPress?: () => void;
  selected?: boolean;
  /** Tag colouring: pastel peach/sky pills, a quiet outline, or a coloured category dot. */
  tone?: 'peach' | 'sky' | 'quiet';
  dotColor?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export const Chip: React.FC<ChipProps> = ({
  label,
  onPress,
  selected,
  tone = 'quiet',
  dotColor,
  accessibilityLabel,
  style,
}) => {
  const { theme } = useTheme();

  if (onPress) {
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ selected: Boolean(selected) }}
        onPress={onPress}
        activeOpacity={0.82}
        style={[
          styles.selectable,
          {
            backgroundColor: selected ? theme.accent : theme.secondarySurface,
            borderColor: selected ? theme.accent : theme.border,
          },
          style,
        ]}
      >
        <Text
          style={[
            styles.selectableText,
            {
              color: selected ? theme.onAccent : theme.text,
              fontFamily: selected ? FONTS.urbanistBold : FONTS.urbanistSemiBold,
            },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  }

  const colors =
    tone === 'peach'
      ? { bg: theme.pastel.peach.bg, fg: theme.pastel.peach.text, border: theme.pastel.peach.bg }
      : tone === 'sky'
        ? { bg: theme.pastel.sky.bg, fg: theme.pastel.sky.text, border: theme.pastel.sky.bg }
        : { bg: 'transparent', fg: theme.secondaryText, border: theme.border };

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[styles.tag, { backgroundColor: colors.bg, borderColor: colors.border }, style]}
    >
      {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
      <Text style={[styles.tagText, { color: colors.fg, fontFamily: FONTS.urbanistSemiBold }]}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  selectable: {
    minHeight: TOUCH_TARGET.min,
    minWidth: 64,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectableText: { fontSize: 15 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  tagText: { fontSize: 12.5 },
});
