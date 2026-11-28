import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  ActivityIndicator,
} from 'react-native';
import { useTheme } from '../theme/useTheme';
import { FONTS } from '../theme/typography';
import { useTaskStore } from '../store/useTaskStore';
import { useEnergyStore } from '../store/useEnergyStore';
import { useAdaptiveEnergyStore } from '../store/useAdaptiveEnergyStore';
import { aiScheduler, AiCommandResult } from '../services/aiScheduler';
import {
  addMinutesToTime,
  getDeviceTimezone,
  getLocalTimeParts,
  utcIsoToLocalParts,
} from '../utils/timezone';
import type { CadenceActivity } from '../theme/colors';

interface CadenceAISheetProps {
  visible: boolean;
  onClose: () => void;
  onReplanRequested?: (reason?: string) => void;
}

export const CadenceAISheet: React.FC<CadenceAISheetProps> = ({
  visible,
  onClose,
  onReplanRequested,
}) => {
  const { theme, isDark } = useTheme();
  const { tasks, createTask, scheduleTaskToTimeline } = useTaskStore();
  const { activeRoutineAtom, dailyBiometrics } = useEnergyStore();

  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isApplyingAction, setIsApplyingAction] = useState(false);
  const [aiResult, setAiResult] = useState<AiCommandResult | null>(null);
  const [actionAppliedMsg, setActionAppliedMsg] = useState<string | null>(null);
  const replanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (replanTimerRef.current) {
        clearTimeout(replanTimerRef.current);
      }
    };
  }, []);

  const quickPrompts = [
    { label: '⚡ Protect deep work', text: 'Schedule a 45m deep work block for my product spec' },
    { label: '🔄 Buffer slump', text: 'Push my afternoon admin tasks back by 30 minutes' },
    { label: '☕ Caffeine cutoff', text: 'When is my caffeine cutoff today?' },
  ];

  const handleSend = async (textToSend?: string) => {
    const q = (textToSend ?? query).trim();
    if (!q || isLoading) return;

    setIsLoading(true);
    setAiResult(null);
    setActionAppliedMsg(null);

    try {
      const result = await aiScheduler.executeNaturalLanguageCommand(q, {
        routine: activeRoutineAtom,
        tasks,
        readinessScore:
          dailyBiometrics?.source === 'measured' ? dailyBiometrics.readinessScore : null,
        adaptiveProfile: useAdaptiveEnergyStore.getState().profile,
      });

      setAiResult(result);

      if (result.actionType === 'REPLAN') {
        replanTimerRef.current = setTimeout(() => {
          onClose();
          onReplanRequested?.(result.replanReason || q);
        }, 900);
      }
    } catch {
      setAiResult({
        actionType: 'GENERAL_ADVICE',
        source: 'offline',
        message: 'Using your personalized circadian routine to keep deep focus protected.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  /**
   * Explicit user confirmation before applying AI schedule mutations.
   */
  const handleConfirmMutation = async () => {
    if (!aiResult || isApplyingAction) return;
    setIsApplyingAction(true);
    const timeZone = getDeviceTimezone();
    const today = getLocalTimeParts(new Date(), timeZone).dateStr;

    try {
      if (aiResult.actionType === 'CREATE_TASK' && aiResult.createTaskData) {
        const data = aiResult.createTaskData;
        const category = (data.category || 'deep_work') as CadenceActivity;
        const newTask = await createTask({
          title: data.title,
          taskCategory: category,
          estimatedDurationMinutes: data.durationMinutes || 45,
          durationMinutes: data.durationMinutes || 45,
          priority: data.priority || 'high',
          requiredEnergy: category === 'deep_work' ? 'high' : 'medium',
          dueDate: today,
          source: aiResult.source === 'ai' ? 'ai' : 'manual',
        });

        const slotTime = (data.suggestedStartTime || '09:00').slice(0, 5);
        await scheduleTaskToTimeline(newTask.id, today, slotTime);
        setActionAppliedMsg(`Scheduled "${data.title}" at ${slotTime}.`);
        setAiResult(null);
      } else if (aiResult.actionType === 'RESCHEDULE_TASK' && aiResult.rescheduleData) {
        const { taskQuery, shiftMinutes } = aiResult.rescheduleData;
        const queryTerm = taskQuery.toLowerCase();
        const targets = tasks.filter(
          (t) =>
            !t.isCompleted &&
            (t.title.toLowerCase().includes(queryTerm) ||
              (t.taskCategory && t.taskCategory.toLowerCase().includes(queryTerm)))
        );

        let movedCount = 0;
        for (const t of targets) {
          if (t.scheduledStartTime) {
            const parts = utcIsoToLocalParts(t.scheduledStartTime, timeZone);
            if (parts) {
              const newTime = addMinutesToTime(parts.hhmm, shiftMinutes || 30);
              await scheduleTaskToTimeline(t.id, parts.dateStr, newTime);
              movedCount++;
            }
          }
        }

        setActionAppliedMsg(
          movedCount > 0
            ? `Shifted ${movedCount} matching task${movedCount > 1 ? 's' : ''} by ${shiftMinutes} min.`
            : `No active scheduled tasks matched "${taskQuery}".`
        );
        setAiResult(null);
      }
    } finally {
      setIsApplyingAction(false);
    }
  };

  const handleChipPress = (promptText: string) => {
    setQuery(promptText);
    handleSend(promptText);
  };

  const handleClose = () => {
    if (replanTimerRef.current) {
      clearTimeout(replanTimerRef.current);
      replanTimerRef.current = null;
    }
    setQuery('');
    setAiResult(null);
    setActionAppliedMsg(null);
    onClose();
  };

  const requiresConfirmation =
    aiResult &&
    (aiResult.actionType === 'CREATE_TASK' || aiResult.actionType === 'RESCHEDULE_TASK');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <TouchableWithoutFeedback onPress={handleClose}>
        <View style={styles.modalOverlay}>
          <TouchableWithoutFeedback>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={styles.keyboardAvoid}
            >
              <View
                style={[
                  styles.sheetContainer,
                  {
                    backgroundColor: isDark ? '#1C2319' : theme.tints.accentTint.bg,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : theme.border,
                  },
                ]}
              >
                <View style={[styles.dragHandle, { backgroundColor: theme.border }]} />

                <View style={styles.headerRow}>
                  <View
                    style={[
                      styles.aiBadge,
                      {
                        backgroundColor: isDark ? 'rgba(56, 225, 176, 0.15)' : 'rgba(0, 0, 0, 0.08)',
                        borderColor: isDark ? 'rgba(56, 225, 176, 0.4)' : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.aiBadgeText,
                        { color: isDark ? '#7FE4D1' : theme.accent, fontFamily: FONTS.urbanistBold },
                      ]}
                    >
                      Cadence
                    </Text>
                  </View>

                  <TouchableOpacity
                    style={[styles.closeBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
                    onPress={handleClose}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.closeIcon, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                      ✕
                    </Text>
                  </TouchableOpacity>
                </View>

                <Text style={[styles.modalTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  How can I help with your schedule?
                </Text>

                <Text style={[styles.modalSubtitle, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  Add a task, move things around, or reschedule your day around your energy.
                </Text>

                {isLoading && (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color={theme.accent} />
                    <Text style={[styles.loadingText, { color: theme.secondaryText, fontFamily: FONTS.urbanistMedium }]}>
                      Finding better times for your tasks...
                    </Text>
                  </View>
                )}

                {actionAppliedMsg && !isLoading && (
                  <View
                    style={[
                      styles.responseCard,
                      { backgroundColor: isDark ? 'rgba(32, 40, 29, 0.85)' : theme.primarySurface, borderColor: '#10B981' },
                    ]}
                  >
                    <Text style={[styles.responseBadge, { color: '#10B981', fontFamily: FONTS.urbanistBold }]}>
                      Schedule updated
                    </Text>
                    <Text style={[styles.responseText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                      {actionAppliedMsg}
                    </Text>
                  </View>
                )}

                {aiResult && !isLoading && (
                  <View
                    style={[
                      styles.responseCard,
                      {
                        backgroundColor: isDark ? 'rgba(32, 40, 29, 0.85)' : theme.primarySurface,
                        borderColor: isDark ? '#38E1B0' : theme.accent,
                      },
                    ]}
                  >
                    <View style={styles.responseHeaderRow}>
                      <Text style={[styles.responseBadge, { color: theme.accent, fontFamily: FONTS.urbanistBold }]}>
                        {aiResult.actionType.replace('_', ' ')}
                        {aiResult.source === 'offline' ? ' · Suggested time' : ''}
                      </Text>
                    </View>
                    <Text style={[styles.responseText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                      {aiResult.message}
                    </Text>

                    {requiresConfirmation && (
                      <View style={styles.confirmRow}>
                        <TouchableOpacity
                          style={[styles.confirmBtn, { backgroundColor: theme.accent }]}
                          onPress={handleConfirmMutation}
                          disabled={isApplyingAction}
                          activeOpacity={0.85}
                        >
                          {isApplyingAction ? (
                            <ActivityIndicator size="small" color={theme.onAccent} />
                          ) : (
                            <Text style={[styles.confirmBtnText, { color: theme.onAccent, fontFamily: FONTS.urbanistBold }]}>
                              {aiResult.actionType === 'CREATE_TASK' ? 'Confirm and schedule' : 'Move task'}
                            </Text>
                          )}
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.cancelBtn, { borderColor: theme.border }]}
                          onPress={() => setAiResult(null)}
                          activeOpacity={0.8}
                        >
                          <Text style={[styles.cancelBtnText, { color: theme.secondaryText }]}>
                            Cancel
                          </Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                )}

                <View style={styles.quickPromptsRow}>
                  {quickPrompts.map((p, idx) => (
                    <TouchableOpacity
                      key={idx}
                      style={[
                        styles.promptChip,
                        { backgroundColor: theme.primarySurface, borderColor: theme.border },
                      ]}
                      onPress={() => handleChipPress(p.text)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.promptChipText, { color: theme.text, fontFamily: FONTS.urbanistMedium }]}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <View
                  style={[
                    styles.inputContainer,
                    { backgroundColor: theme.primarySurface, borderColor: theme.border },
                  ]}
                >
                  <TextInput
                    style={[styles.inputField, { color: theme.text, fontFamily: FONTS.urbanistRegular }]}
                    value={query}
                    onChangeText={setQuery}
                    placeholder="e.g. Schedule a 45m deep work block..."
                    placeholderTextColor={theme.secondaryText}
                    returnKeyType="send"
                    onSubmitEditing={() => handleSend()}
                  />

                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Send question"
                    style={[styles.sendBtn, { backgroundColor: theme.accent }]}
                    onPress={() => handleSend()}
                    disabled={isLoading || !query.trim()}
                    activeOpacity={0.8}
                  >
                    <Text style={[styles.sendIcon, { color: theme.onAccent }]}>↑</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </KeyboardAvoidingView>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-end',
  },
  keyboardAvoid: { width: '100%' },
  sheetContainer: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 40 : 28,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
    opacity: 0.6,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  aiBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
  },
  aiBadgeText: { fontSize: 12 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeIcon: { fontSize: 12 },
  modalTitle: { fontSize: 20, marginBottom: 4 },
  modalSubtitle: { fontSize: 13, marginBottom: 16, lineHeight: 18 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  loadingText: { fontSize: 13 },
  responseCard: { padding: 14, borderRadius: 18, borderWidth: 1.2, marginBottom: 16 },
  responseHeaderRow: { marginBottom: 4 },
  responseBadge: { fontSize: 10.5, letterSpacing: 1, marginBottom: 4 },
  responseText: { fontSize: 14, lineHeight: 20 },
  confirmRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  confirmBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnText: { fontSize: 13, color: '#0A0B0D' },
  cancelBtn: {
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: { fontSize: 13, fontWeight: '600' },
  quickPromptsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  promptChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
  },
  promptChipText: { fontSize: 12 },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 6,
    height: 48,
  },
  inputField: { flex: 1, fontSize: 14 },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendIcon: { fontSize: 18, color: '#0A0B0D', fontWeight: '700' },
});
