import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { X } from 'lucide-react-native';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { useTaskStore } from '../../store/useTaskStore';
import { TAB_BAR_HEIGHT, useSafeInsets } from './SafeArea';

export const UndoDeleteSnackbar: React.FC = () => {
  const { theme, isDark } = useTheme();
  const insets = useSafeInsets();
  const pendingUndo = useTaskStore((s) => s.pendingUndo);
  const performUndo = useTaskStore((s) => s.performUndo);
  const dismissUndo = useTaskStore((s) => s.dismissUndo);

  if (!pendingUndo) return null;

  const bottomOffset = TAB_BAR_HEIGHT + Math.max(insets.bottom, 12) + 12;

  return (
    <View style={[styles.wrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.snackbar,
          {
            backgroundColor: isDark ? '#1B2219' : '#1E241C',
            borderColor: theme.primaryOlive,
          },
        ]}
      >
        <Text
          style={[styles.messageText, { fontFamily: FONTS.urbanistMedium }]}
          numberOfLines={1}
        >
          {pendingUndo.message}
        </Text>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Undo last action"
            onPress={() => {
              void performUndo();
            }}
            style={[styles.undoBtn, { backgroundColor: theme.primaryOlive }]}
            activeOpacity={0.85}
          >
            <Text style={[styles.undoText, { color: theme.onPrimaryOlive, fontFamily: FONTS.urbanistBold }]}>
              Undo
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
            onPress={dismissUndo}
            style={styles.dismissBtn}
            activeOpacity={0.75}
          >
            <X size={16} color="#D1D5DB" strokeWidth={2.2} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 80,
    alignItems: 'center',
  },
  snackbar: {
    width: '100%',
    maxWidth: 440,
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  messageText: {
    flex: 1,
    color: '#F4F4F0',
    fontSize: 13.5,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  undoBtn: {
    minHeight: 48,
    minWidth: 68,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  undoText: {
    fontSize: 13.5,
  },
  dismissBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
