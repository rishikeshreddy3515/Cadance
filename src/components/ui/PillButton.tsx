import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { TOUCH_TARGET } from '../../theme/tokens';

type IconComponent = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export interface PillButtonProps {
  label: string;
  onPress?: () => void;
  /** filled = the one primary action; tonal = secondary on a card; outline = quiet alternative; danger = destructive. */
  variant?: 'filled' | 'tonal' | 'outline' | 'danger';
  icon?: IconComponent;
  accessibilityLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  /** Stretch to share a row with siblings. */
  grow?: boolean;
  size?: 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
}

export const PillButton: React.FC<PillButtonProps> = ({
  label,
  onPress,
  variant = 'filled',
  icon: Icon,
  accessibilityLabel,
  disabled,
  loading,
  grow,
  size = 'md',
  style,
}) => {
  const { theme } = useTheme();

  const palette = {
    filled: { bg: theme.accent, fg: theme.onAccent, border: theme.accent },
    tonal: { bg: theme.secondarySurface, fg: theme.text, border: theme.secondarySurface },
    outline: { bg: 'transparent', fg: theme.text, border: theme.border },
    danger: { bg: 'transparent', fg: theme.error, border: theme.error },
  }[variant];

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      activeOpacity={0.82}
      style={[
        styles.base,
        size === 'lg' && styles.large,
        grow && styles.grow,
        { backgroundColor: palette.bg, borderColor: palette.border, opacity: disabled ? 0.45 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {Icon ? <Icon size={size === 'lg' ? 18 : 16} color={palette.fg} strokeWidth={2.3} /> : null}
          <Text
            style={[
              styles.label,
              size === 'lg' && styles.labelLarge,
              {
                color: palette.fg,
                fontFamily: variant === 'filled' ? FONTS.urbanistBold : FONTS.urbanistSemiBold,
              },
            ]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH_TARGET.min,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  large: { minHeight: 56 },
  grow: { flex: 1 },
  label: { fontSize: 15 },
  labelLarge: { fontSize: 16.5 },
});
