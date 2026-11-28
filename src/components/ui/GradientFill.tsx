import React, { useId } from 'react';
import { StyleSheet, View, ViewStyle, StyleProp } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { GradientStops } from '../../theme/colors';

interface GradientFillProps {
  stops: GradientStops;
  /** 'diagonal' runs top-left to bottom-right; 'vertical' top to bottom; 'glow' is a radial bloom from the top. */
  shape?: 'diagonal' | 'vertical' | 'glow';
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

/** Absolutely-filled gradient layer. Place it as the first child of a container with overflow hidden. */
export const GradientFill: React.FC<GradientFillProps> = ({
  stops,
  shape = 'diagonal',
  opacity = 1,
  style,
}) => {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          {shape === 'glow' ? (
            <RadialGradient id={id} cx="30%" cy="0%" rx="95%" ry="75%" fx="30%" fy="0%">
              <Stop offset="0" stopColor={stops[0]} stopOpacity={opacity} />
              <Stop offset="0.55" stopColor={stops[1]} stopOpacity={opacity * 0.35} />
              <Stop offset="1" stopColor={stops[1]} stopOpacity={0} />
            </RadialGradient>
          ) : (
            <LinearGradient
              id={id}
              x1="0"
              y1="0"
              x2={shape === 'vertical' ? '0' : '1'}
              y2="1"
            >
              <Stop offset="0" stopColor={stops[0]} stopOpacity={opacity} />
              <Stop offset="1" stopColor={stops[1]} stopOpacity={opacity} />
            </LinearGradient>
          )}
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
};
