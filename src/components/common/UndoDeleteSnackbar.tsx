import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { useTaskStore } from '../../store/useTaskStore';

export const UndoDeleteSnackbar: React.FC = () => {
  const { theme, isDark } = useTheme();
  const recentlyDeletedTask = useTaskStore((s) => s.recentlyDeletedTask);
  const undoDeleteTask = useTaskStore((s) => s.undoDeleteTask);
  const dismissUndoDelete = useTaskStore((s) => s.dismissUndoDelete);

  if (!recentlyDeletedTask) return null;

  return (
    <View style={styles.wrapper} pointerEvents="box-none">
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
          Deleted &ldquo;{recentlyDeletedTask.task.title}&rdquo;
        </Text>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Undo delete task"
            onPress={() => {
              void undoDeleteTask();
            }}
            style={[styles.undoBtn, { backgroundColor: theme.primaryOlive }]}
            activeOpacity={0.85}
          >
            <Text style={[styles.undoText, { fontFamily: FONTS.urbanistBold }]}>
              UNDO
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
            onPress={dismissUndoDelete}
            style={styles.dismissBtn}
            activeOpacity={0.75}
          >
            <Text style={styles.dismissText}>✕</Text>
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
    bottom: 92,
    zIndex: 80,
    alignItems: 'center',
  },
  snackbar: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 10,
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
    fontSize: 13,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  undoBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  undoText: {
    color: '#0A0B0D',
    fontSize: 12,
    letterSpacing: 0.5,
  },
  dismissBtn: {
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  dismissText: {
    color: '#9AA396',
    fontSize: 13,
    fontWeight: '700',
  },
});
