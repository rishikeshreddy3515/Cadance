import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { CalendarDays, Plus, Sun, User } from 'lucide-react-native';
import { useTheme } from '../theme/useTheme';
import { FONTS } from '../theme/typography';
import { useSafeInsets } from '../components/common/SafeArea';

export type NavTab = 'Today' | 'Week' | 'Profile';

interface CadenceTabBarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onPressAdd: () => void;
  onLongPressAi?: () => void;
}

export const CadenceTabBar: React.FC<CadenceTabBarProps> = ({
  activeTab,
  onSelectTab,
  onPressAdd,
  onLongPressAi,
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
    const iconColor = isActive ? theme.primaryOlive : theme.secondaryText;

    return (
      <TouchableOpacity
        key={tab}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: isActive }}
        style={[
          styles.tabItem,
          isActive && {
            backgroundColor: isDark ? 'rgba(183, 211, 106, 0.14)' : 'rgba(91, 138, 60, 0.12)',
          },
        ]}
        onPress={() => onSelectTab(tab)}
        onLongPress={extraLongPress}
        delayLongPress={400}
        activeOpacity={0.8}
      >
        <IconComponent size={20} color={iconColor} strokeWidth={isActive ? 2.4 : 2} />
        <Text
          style={[
            styles.tabLabel,
            {
              color: isActive ? theme.text : theme.secondaryText,
              fontFamily: isActive ? FONTS.urbanistBold : FONTS.urbanistMedium,
            },
          ]}
        >
          {label}
        </Text>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.tabBarHost,
        {
          backgroundColor: theme.background,
          borderTopColor: theme.border,
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      <View
        style={[
          styles.floatingTabBar,
          {
            backgroundColor: isDark ? '#1D241A' : '#FCFBF7',
            borderColor: theme.border,
          },
        ]}
      >
        {renderNavItem('Today', 'Today', Sun)}

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Add task"
          style={[styles.centerAddBtn, { backgroundColor: theme.primaryOlive }]}
          onPress={onPressAdd}
          activeOpacity={0.85}
        >
          <Plus size={24} color={theme.onPrimaryOlive} strokeWidth={2.5} />
        </TouchableOpacity>

        {renderNavItem('Week', 'Week', CalendarDays)}

        {renderNavItem('Profile', 'Me', User, onLongPressAi)}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  tabBarHost: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  floatingTabBar: {
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  tabItem: {
    minWidth: 64,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  tabLabel: {
    fontSize: 12,
  },
  centerAddBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 6,
  },
});
