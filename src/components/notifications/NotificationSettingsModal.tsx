import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { ModalSafeContainer } from '../common/SafeArea';
import { useTheme } from '../../theme/useTheme';
import { FONTS } from '../../theme/typography';
import { useNotificationStore } from '../../store/useNotificationStore';
import { notificationScheduler } from '../../services/notificationScheduler';
import { isValidTimeHHMM, normalizeHHMM } from '../../utils/taskEditing';

interface NotificationSettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

const LEAD_OPTIONS = [0, 5, 10, 15, 30];

export const NotificationSettingsModal: React.FC<NotificationSettingsModalProps> = ({
  visible,
  onClose,
}) => {
  const { theme } = useTheme();
  const settings = useNotificationStore((s) => s.settings);
  const permissionStatus = useNotificationStore((s) => s.permissionStatus);
  const scheduledCount = useNotificationStore((s) => s.scheduledCount);
  const refreshPermissionStatus = useNotificationStore((s) => s.refreshPermissionStatus);
  const requestPermissionAndEnable = useNotificationStore((s) => s.requestPermissionAndEnable);
  const updateSettings = useNotificationStore((s) => s.updateSettings);

  const [quietStartDraft, setQuietStartDraft] = useState(settings.quietStart);
  const [quietEndDraft, setQuietEndDraft] = useState(settings.quietEnd);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      void refreshPermissionStatus();
    }
  }, [visible, refreshPermissionStatus]);

  const handleSaveQuietWindow = async () => {
    const startNorm = normalizeHHMM(quietStartDraft);
    const endNorm = normalizeHHMM(quietEndDraft);
    if (!startNorm || !endNorm || !isValidTimeHHMM(startNorm) || !isValidTimeHHMM(endNorm)) {
      setFeedback('Enter valid 24-hour times in HH:MM format (e.g. 22:00 and 07:00).');
      return;
    }
    await updateSettings({ quietStart: startNorm, quietEnd: endNorm });
    setQuietStartDraft(startNorm);
    setQuietEndDraft(endNorm);
    setFeedback(`Quiet hours updated: ${startNorm} – ${endNorm}. Reminders rescheduled.`);
  };

  const handleTest = async () => {
    const res = await notificationScheduler.sendTestNotification();
    setFeedback(
      res.ok
        ? 'Test notification scheduled! It will appear in ~2 seconds.'
        : res.error || 'Could not trigger test notification.'
    );
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      onShow={() => {
        setQuietStartDraft(settings.quietStart);
        setQuietEndDraft(settings.quietEnd);
        setFeedback(null);
        void refreshPermissionStatus();
      }}
    >
      <ModalSafeContainer backgroundColor={theme.background}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <View>
            <Text style={[styles.title, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
              Notifications & Quiet Hours
            </Text>
            <Text style={[styles.subtitle, { color: theme.secondaryText }]}>
              {permissionStatus === 'granted'
                ? `${scheduledCount} upcoming local reminders queued`
                : permissionStatus === 'blocked'
                  ? 'Blocked in Android Settings'
                  : 'Local reminder permission required'}
            </Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={[styles.closeBtn, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}
          >
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>✕</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {permissionStatus !== 'granted' && (
            <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: '#F59E0B' }]}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {permissionStatus === 'blocked'
                  ? 'Notifications blocked in Settings'
                  : 'Allow local notifications'}
              </Text>
              <Text style={[styles.cardSub, { color: theme.secondaryText }]}>
                Cadence sends reminders locally on your device without needing an internet connection or push server.
              </Text>
              <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: theme.primaryOlive }]}
                onPress={() => {
                  if (permissionStatus === 'blocked') {
                    notificationScheduler.openAppSettings();
                  } else {
                    void requestPermissionAndEnable();
                  }
                }}
              >
                <Text style={[styles.primaryBtnText, { color: theme.background }]}>
                  {permissionStatus === 'blocked' ? 'Open Android Settings' : 'Grant Notification Permission'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {feedback && (
            <View style={[styles.card, { backgroundColor: theme.secondarySurface, borderColor: theme.primaryOlive }]}>
              <Text style={{ color: theme.text, fontSize: 13 }}>{feedback}</Text>
            </View>
          )}

          {/* Master Switch */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Enable Local Reminders</Text>
                <Text style={[styles.rowSub, { color: theme.secondaryText }]}>
                  Uses best-effort OS scheduling (no intrusive exact alarm permissions)
                </Text>
              </View>
              <Switch
                value={settings.enabled}
                onValueChange={(v) => {
                  void updateSettings({ enabled: v });
                }}
                trackColor={{ false: theme.border, true: theme.primaryOlive }}
              />
            </View>
          </View>

          {/* Per-type toggles + Lead time */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <Text style={[styles.sectionLabel, { color: theme.secondaryText }]}>REMINDER TYPES</Text>

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Task Start Reminders</Text>
                <Text style={[styles.rowSub, { color: theme.secondaryText }]}>
                  Alert before scheduled tasks begin
                </Text>
              </View>
              <Switch
                value={settings.taskStartEnabled}
                disabled={!settings.enabled}
                onValueChange={(v) => {
                  void updateSettings({ taskStartEnabled: v });
                }}
                trackColor={{ false: theme.border, true: theme.primaryOlive }}
              />
            </View>

            {settings.taskStartEnabled && (
              <View style={styles.leadBlock}>
                <Text style={[styles.leadLabel, { color: theme.secondaryText }]}>Lead time before start</Text>
                <View style={styles.chipRow}>
                  {LEAD_OPTIONS.map((mins) => {
                    const active = settings.taskLeadMinutes === mins;
                    return (
                      <TouchableOpacity
                        key={mins}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active ? theme.primaryOlive : theme.secondarySurface,
                            borderColor: theme.border,
                          },
                        ]}
                        onPress={() => {
                          void updateSettings({ taskLeadMinutes: mins });
                        }}
                      >
                        <Text
                          style={{
                            color: active ? theme.background : theme.text,
                            fontSize: 12.5,
                            fontWeight: '600',
                          }}
                        >
                          {mins === 0 ? 'At start' : `${mins}m before`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Energy Peak Alerts</Text>
                <Text style={[styles.rowSub, { color: theme.secondaryText }]}>
                  Notify when your circadian peak focus window begins
                </Text>
              </View>
              <Switch
                value={settings.energyPeakEnabled}
                disabled={!settings.enabled}
                onValueChange={(v) => {
                  void updateSettings({ energyPeakEnabled: v });
                }}
                trackColor={{ false: theme.border, true: theme.primaryOlive }}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Daily Planning Prompt</Text>
                <Text style={[styles.rowSub, { color: theme.secondaryText }]}>
                  Morning nudge 15m after your routine wake time
                </Text>
              </View>
              <Switch
                value={settings.dailyPlanEnabled}
                disabled={!settings.enabled}
                onValueChange={(v) => {
                  void updateSettings({ dailyPlanEnabled: v });
                }}
                trackColor={{ false: theme.border, true: theme.primaryOlive }}
              />
            </View>

            <View style={[styles.divider, { backgroundColor: theme.border }]} />

            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Overdue Task Nudges</Text>
                <Text style={[styles.rowSub, { color: theme.secondaryText }]}>
                  Follow-up reminder if a scheduled block slips
                </Text>
              </View>
              <Switch
                value={settings.overdueEnabled}
                disabled={!settings.enabled}
                onValueChange={(v) => {
                  void updateSettings({ overdueEnabled: v });
                }}
                trackColor={{ false: theme.border, true: theme.primaryOlive }}
              />
            </View>
          </View>

          {/* Quiet Hours */}
          <View style={[styles.card, { backgroundColor: theme.primarySurface, borderColor: theme.border }]}>
            <View style={styles.switchRow}>
              <View style={styles.switchTextWrap}>
                <Text style={[styles.rowTitle, { color: theme.text }]}>Quiet Hours</Text>
                <Text style={[styles.rowSub, { color: theme.secondaryText }]}>
                  Suppresses scheduled alerts during rest hours
                </Text>
              </View>
              <Switch
                value={settings.quietHoursEnabled}
                disabled={!settings.enabled}
                onValueChange={(v) => {
                  void updateSettings({ quietHoursEnabled: v });
                }}
                trackColor={{ false: theme.border, true: theme.primaryOlive }}
              />
            </View>

            {settings.quietHoursEnabled && (
              <View style={styles.quietInputsWrap}>
                <View style={styles.quietRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.leadLabel, { color: theme.secondaryText }]}>Quiet Start (24h)</Text>
                    <TextInput
                      value={quietStartDraft}
                      onChangeText={setQuietStartDraft}
                      placeholder="22:00"
                      placeholderTextColor={theme.secondaryText}
                      style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.leadLabel, { color: theme.secondaryText }]}>Quiet End (24h)</Text>
                    <TextInput
                      value={quietEndDraft}
                      onChangeText={setQuietEndDraft}
                      placeholder="07:00"
                      placeholderTextColor={theme.secondaryText}
                      style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={[styles.secondaryBtn, { borderColor: theme.border, backgroundColor: theme.secondarySurface }]}
                  onPress={handleSaveQuietWindow}
                >
                  <Text style={{ color: theme.text, fontWeight: '600', fontSize: 13 }}>
                    Save Quiet Window
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: theme.secondarySurface, borderWidth: 1, borderColor: theme.border }]}
            onPress={handleTest}
          >
            <Text style={[styles.primaryBtnText, { color: theme.text }]}>
              🔔 Send Test Notification (2s)
            </Text>
          </TouchableOpacity>

          <Text style={[styles.footnote, { color: theme.secondaryText }]}>
            Note: Reopening Cadence after a phone reboot refreshes any upcoming reminders cleared by Android OS.
          </Text>
        </ScrollView>
        </KeyboardAvoidingView>
      </ModalSafeContainer>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 21 },
  subtitle: { fontSize: 12.5, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { padding: 20, paddingBottom: 48, gap: 14 },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  cardSub: { fontSize: 12.5, lineHeight: 18, marginBottom: 12 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 1, marginBottom: 12 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchTextWrap: { flex: 1 },
  rowTitle: { fontSize: 14.5, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  divider: { height: 1, marginVertical: 12 },
  leadBlock: { marginTop: 12 },
  leadLabel: { fontSize: 12, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 12, borderWidth: 1 },
  quietInputsWrap: { marginTop: 12 },
  quietRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  primaryBtn: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  footnote: { fontSize: 11.5, lineHeight: 16, textAlign: 'center', marginTop: 4 },
});
