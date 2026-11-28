import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { BlurView } from 'expo-blur';
import { CalendarDays, Plus, Sun, User } from 'lucide-react-native';
import { useTheme } from '../theme/useTheme';
import { FONTS } from '../theme/typography';
import { withAlpha } from '../theme/tokens';
import { useSafeInsets } from '../components/common/SafeArea';
import { GradientFill } from '../components/ui/GradientFill';

export type NavTab = 'Today' | 'Week' | 'Profile';

interface CadenceTabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onPressAdd: () => void;
  onLongPressAi?: () => void;
  /** Content to blur behind the glass bar (Android needs an explicit BlurTargetView). */
  blurTarget?: React.ComponentProps<typeof BlurView>['blurTarget'];
}

export const CadenceTabBar: React.FC<CadenceTabBarProps> = ({
  activeTab,
  onSelectTab,
  onPressAdd,
  onLongPressAi,
  blurTarget,
}) => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();

  const renderNavItem = (
    tab: NavTab,
    label: string,
    IconComponent: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>,
    extraLongPress?: () => void
  ) => {
    const isActive = activeTab === tab;
    // Selected tab is an inverted pill: the brightest thing in the bar after the add button.
    const fg = isActive ? theme.background : theme.secondaryText;

    return (
      <TouchableOpacity
        key={tab}
        accessibilityRole="tab"
        accessibilityLabel={extraLongPress ? `${label}. Long press to ask Cadence` : label}
        accessibilityState={{ selected: isActive }}
        style={[styles.tabItem, isActive && { backgroundColor: theme.text }]}
        onPress={() => onSelectTab(tab)}
        onLongPress={extraLongPress}
        delayLongPress={400}
        activeOpacity={0.8}
      >
        <IconComponent size={19} color={fg} strokeWidth={isActive ? 2.4 : 2} />
        <Text
          style={[
            styles.tabLabel,
            { color: fg, fontFamily: isActive ? FONTS.urbanistBold : FONTS.urbanistMedium },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { paddingBottom: Math.max(insets.bottom, 12) }]}
    >
      <View style={[styles.glassPill, { borderColor: theme.cardGlassBorder }]}>
        <BlurView
          style={StyleSheet.absoluteFill}
          intensity={40}
          tint={isDark ? 'dark' : 'light'}
          blurMethod="dimezisBlurViewSdk31Plus"
          blurTarget={blurTarget}
        />
        {/* Tint keeps labels legible where the blur falls back to plain translucency. */}
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: withAlpha(theme.primarySurface, isDark ? 0.72 : 0.78) },
          ]}
        />
        {renderNavItem('Today', 'Today', Sun)}
        {renderNavItem('Week', 'Week', CalendarDays)}
        {renderNavItem('Profile', 'Me', User, onLongPressAi)}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Add task"
        style={styles.addBtn}
        onPress={onPressAdd}
        activeOpacity={0.85}
      >
        <GradientFill stops={theme.accentGradient} />
        <Plus size={26} color={theme.onAccent} strokeWidth={2.5} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  glassPill: {
    flex: 1,
    height: 64,
    borderRadius: 32,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 7,
  },
  tabItem: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tabLabel: {
    fontSize: 13,
  },
  addBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
