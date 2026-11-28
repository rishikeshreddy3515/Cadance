import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Platform,
  AppState,
} from 'react-native';
import { SafeAreaView, useSafeInsets } from '../components/common/SafeArea';
import { useTheme } from '../theme/useTheme';
import { FONTS } from '../theme/typography';
import { DotMatrixBackground } from '../components/common/DotMatrixBackground';
import { syncService, ConnectedSourcesConfig } from '../services/syncService';
import {
  getHealthConnectStatus,
  healthConnectService,
  type HealthConnectStatusDetail,
} from '../services/healthConnect';
import {
  deviceCalendarService,
  type DeviceCalendarPermissionInfo,
} from '../services/deviceCalendar';
import type { DeviceCalendarCandidate } from '../utils/deviceCalendarMapper';
import { useSystemStore } from '../store/useSystemStore';
import { getDigitalWellbeingProvider } from '../services/digitalWellbeingProvider';
import { useAdaptiveEnergyStore, syncRecentDigitalWellbeing } from '../store/useAdaptiveEnergyStore';

const DISTRACTION_APPS: { pkg: string; label: string }[] = [
  { pkg: 'com.instagram.android', label: 'Instagram' },
  { pkg: 'com.google.android.youtube', label: 'YouTube' },
  { pkg: 'com.reddit.frontpage', label: 'Reddit' },
  { pkg: 'com.twitter.android', label: 'X' },
  { pkg: 'com.snapchat.android', label: 'Snapchat' },
  { pkg: 'com.zhiliaoapp.musically', label: 'TikTok' },
  { pkg: 'com.facebook.katana', label: 'Facebook' },
  { pkg: 'com.android.chrome', label: 'Chrome (browser)' },
];

interface ConnectionItem {
  id: 'health' | 'gcal' | 'todoist' | 'glucose';
  badge: string;
  name: string;
  description: string;
  enabled: boolean;
  availabilityNote?: string;
}

interface ConnectScreenProps {
  onComplete?: () => void;
}

export const ConnectScreen: React.FC<ConnectScreenProps> = ({ onComplete }) => {
  const { theme, isDark, toggleTheme } = useTheme();
  const insets = useSafeInsets();
  const showExperimental = useSystemStore(
    (s) => Boolean(s.featureFlagsAtom?.showExperimentalIntegrations)
  );

  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [calPermInfo, setCalPermInfo] = useState<DeviceCalendarPermissionInfo | null>(null);
  const [deviceCalendars, setDeviceCalendars] = useState<DeviceCalendarCandidate[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState<string | null>(null);
  const [writeTasksToCal, setWriteTasksToCal] = useState(false);
  const [hcStatus, setHcStatus] = useState<HealthConnectStatusDetail>(() => getHealthConnectStatus());
  const [isDeletingHealth, setIsDeletingHealth] = useState(false);
  const wellbeing = getDigitalWellbeingProvider();
  const usageSupported = wellbeing.isSupported();
  const [usageGranted, setUsageGranted] = useState(false);
  const [isSyncingUsage, setIsSyncingUsage] = useState(false);
  const distractionPackages = useAdaptiveEnergyStore((s) => s.distractionPackages);
  const setDistractionPackages = useAdaptiveEnergyStore((s) => s.setDistractionPackages);

  const [connections, setConnections] = useState<ConnectionItem[]>([
    {
      id: 'health',
      badge: 'H',
      name: 'Health Connect',
      description: 'Read-only Sleep, HRV, Heart Rate',
      enabled: false,
      availabilityNote: hcStatus.available
        ? 'Native module ready'
        : hcStatus.reason,
    },
    {
      id: 'gcal',
      badge: 'C',
      name: 'On-Device Calendar',
      description: 'Read meetings & sync scheduled tasks',
      enabled: false,
      availabilityNote: 'Uses Android Calendar (auto-synced with Google)',
    },
    {
      id: 'todoist',
      badge: 'T',
      name: 'Todoist',
      description: 'Pull in your tasks',
      enabled: false,
    },
    {
      id: 'glucose',
      badge: 'N',
      name: 'Glucose sensor',
      description: 'NFC scan, optional',
      enabled: false,
    },
  ]);

  const refreshCalendarMetadata = async () => {
    const perm = await deviceCalendarService.getPermissionState();
    setCalPermInfo(perm);
    if (perm.granted) {
      const { calendars, preferred } = await deviceCalendarService.listDeviceCalendars();
      setDeviceCalendars(calendars.filter((c) => c.allowsModifications !== false));
      setSelectedCalendarId(preferred?.id ?? null);
    }
    const writeEnabled = await deviceCalendarService.isWriteTasksEnabled();
    setWriteTasksToCal(writeEnabled);
  };

  useEffect(() => {
    let active = true;
    Promise.all([
      syncService.getConnectedSources(),
      deviceCalendarService.getPermissionState(),
      deviceCalendarService.isWriteTasksEnabled(),
      healthConnectService.checkAvailability(),
    ])
      .then(async ([cfg, perm, writeEnabled, hcAvail]) => {
        if (!active) return;
        setHcStatus(hcAvail);
        setConnections((prev) =>
          prev.map((c) => ({
            ...c,
            enabled: cfg[c.id as keyof ConnectedSourcesConfig] ?? c.enabled,
            availabilityNote:
              c.id === 'health'
                ? hcAvail.available
                  ? 'Native module ready'
                  : hcAvail.reason
                : c.availabilityNote,
          }))
        );
        setCalPermInfo(perm);
        setWriteTasksToCal(writeEnabled);
        if (perm.granted) {
          const { calendars, preferred } = await deviceCalendarService.listDeviceCalendars();
          if (!active) return;
          setDeviceCalendars(calendars.filter((c) => c.allowsModifications !== false));
          setSelectedCalendarId(preferred?.id ?? null);
        }
      })
      .catch(() => { });

    return () => {
      active = false;
    };
  }, []);

  // Usage Access is granted in system Settings, so re-check whenever the user comes back (grant or revoke)
  useEffect(() => {
    let active = true;
    const check = () => {
      void wellbeing.hasPermission().then((granted) => {
        if (active) setUsageGranted(granted);
      });
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [wellbeing]);

  const usageStatus = !usageSupported
    ? 'Requires Android Dev Build'
    : usageGranted
      ? 'Connected'
      : 'Permission needed';

  const handleSyncUsage = async () => {
    setIsSyncingUsage(true);
    try {
      const learned = await syncRecentDigitalWellbeing({ force: true });
      setStatusMessage(
        learned === null
          ? 'Screen time sync failed. Cadence will retry next time you open the app.'
          : learned > 0
            ? `Learned from ${learned} finished hour${learned === 1 ? '' : 's'}.`
            : 'Up to date. An hour is learned from once it has ended.'
      );
    } finally {
      setIsSyncingUsage(false);
    }
  };

  const toggleDistractionApp = (pkg: string) => {
    void setDistractionPackages(
      distractionPackages.includes(pkg)
        ? distractionPackages.filter((p) => p !== pkg)
        : [...distractionPackages, pkg]
    );
  };

  const visibleConnections = connections.filter((c) => {
    if (c.id === 'todoist' || c.id === 'glucose') {
      return showExperimental;
    }
    return true;
  });

  const persistConnectionState = (id: ConnectionItem['id'], enabled: boolean) => {
    setConnections((prev) => {
      const updated = prev.map((item) => (item.id === id ? { ...item, enabled } : item));
      const config: ConnectedSourcesConfig = {
        health: updated.find((c) => c.id === 'health')?.enabled ?? false,
        gcal: updated.find((c) => c.id === 'gcal')?.enabled ?? false,
        todoist: updated.find((c) => c.id === 'todoist')?.enabled ?? false,
        glucose: updated.find((c) => c.id === 'glucose')?.enabled ?? false,
      };
      void syncService.setConnectedSources(config);
      return updated;
    });
  };

  const toggleConnection = async (id: ConnectionItem['id']) => {
    if (id === 'health') {
      const current = connections.find((c) => c.id === 'health')?.enabled ?? false;
      if (!current) {
        const latestHc = await healthConnectService.checkAvailability();
        setHcStatus(latestHc);
        if (!latestHc.available) {
          setStatusMessage(latestHc.reason);
          persistConnectionState('health', false);
          return;
        }
        const perm = await healthConnectService.requestPermissions();
        setStatusMessage(perm.message);
        if (!perm.grantedAny) {
          persistConnectionState('health', false);
          return;
        }
      } else {
        setStatusMessage(null);
      }
      persistConnectionState('health', !current);
      return;
    }

    if (id === 'gcal') {
      const current = connections.find((c) => c.id === 'gcal')?.enabled ?? false;
      if (!current) {
        const perm = await deviceCalendarService.requestPermission();
        setCalPermInfo(perm);
        if (!perm.granted) {
          setStatusMessage(perm.message);
          persistConnectionState('gcal', false);
          return;
        }
        await refreshCalendarMetadata();
      }
      setStatusMessage(null);
      persistConnectionState('gcal', !current);
      return;
    }

    setStatusMessage(null);
    const current = connections.find((c) => c.id === id)?.enabled ?? false;
    persistConnectionState(id, !current);
  };

  const handleToggleWriteTasksToCalendar = async () => {
    const next = !writeTasksToCal;
    if (next) {
      const perm = await deviceCalendarService.requestPermission();
      setCalPermInfo(perm);
      if (!perm.granted) {
        setStatusMessage(perm.message);
        return;
      }
      await refreshCalendarMetadata();
    }
    await deviceCalendarService.setWriteTasksEnabled(next);
    setWriteTasksToCal(next);
  };

  const handleSelectDeviceCalendar = async (calId: string) => {
    setSelectedCalendarId(calId);
    await deviceCalendarService.setSelectedCalendarId(calId);
  };

  const handleSaveAndSync = async () => {
    setIsSyncing(true);
    try {
      await syncService.syncAll();
    } catch {
      // Handled gracefully
    } finally {
      setIsSyncing(false);
      onComplete?.();
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <DotMatrixBackground />

      <SafeAreaView style={styles.safeArea}>
        <View style={styles.topBar}>
          <TouchableOpacity
            style={[
              styles.themeToggle,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={toggleTheme}
            activeOpacity={0.8}
          >
            <Text style={[styles.themeToggleText, { color: theme.secondaryText }]}>
              {isDark ? '🌙 Moonlight' : '☀️ Daylight'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.themeToggle,
              { backgroundColor: theme.primarySurface, borderColor: theme.border },
            ]}
            onPress={onComplete}
            activeOpacity={0.8}
          >
            <Text style={[styles.themeToggleText, { color: theme.text }]}>✕ Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.brandLabel, { color: theme.secondaryText, fontFamily: FONTS.urbanistSemiBold }]}>
            CADENCE · INTEGRATIONS
          </Text>

          <Text style={[styles.heading, { color: theme.text, fontFamily: FONTS.urbanistLight }]}>
            Let your body set the schedule
          </Text>

          <Text style={[styles.subheading, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
            Connect supported sources that shape your daily energy curve and schedule.
          </Text>

          {statusMessage && (
            <View style={[styles.noticeCard, { backgroundColor: theme.secondarySurface, borderColor: theme.border }]}>
              <Text style={[styles.noticeText, { color: theme.text }]}>{statusMessage}</Text>
            </View>
          )}

          <View style={styles.cardsContainer}>
            {visibleConnections.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: theme.primarySurface,
                    borderColor: theme.border,
                  },
                ]}
                activeOpacity={0.85}
                onPress={() => toggleConnection(item.id)}
              >
                <View style={styles.cardInner}>
                  <View
                    style={[
                      styles.badgeCircle,
                      {
                        backgroundColor: theme.secondarySurface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.badgeText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                      {item.badge}
                    </Text>
                  </View>

                  <View style={styles.cardInfo}>
                    <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                      {item.name}
                    </Text>
                    <Text style={[styles.cardDescription, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                      {item.description}
                    </Text>
                    {item.availabilityNote && (
                      <Text style={[styles.availNote, { color: theme.secondaryText }]}>
                        {item.availabilityNote}
                      </Text>
                    )}
                  </View>

                  <View
                    style={[
                      styles.switchPill,
                      {
                        backgroundColor: item.enabled
                          ? theme.accent
                          : isDark
                            ? '#2F2F33'
                            : '#DDD8CE',
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.switchKnob,
                        { left: item.enabled ? 22 : 3 },
                      ]}
                    />
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.privacyNote, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
            Raw wearable HRV and heart rate metrics remain private and are never sent to AI models.
          </Text>

          {Platform.OS === 'android' && (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.primarySurface, borderColor: theme.border, marginTop: 16 },
              ]}
            >
              <View style={styles.cardInner}>
                <View
                  style={[
                    styles.badgeCircle,
                    { backgroundColor: theme.secondarySurface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.badgeText, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>S</Text>
                </View>
                <View style={styles.cardInfo}>
                  <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                    Screen Time & Focus Habits (Android)
                  </Text>
                  <Text style={[styles.cardDescription, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                    Analyzes hourly focus vs. distraction patterns strictly on your phone. Raw app usage never leaves
                    your device.
                  </Text>
                  <Text
                    accessibilityLabel={`Screen time status: ${usageStatus}`}
                    style={[styles.availNote, { color: theme.secondaryText }]}
                  >
                    {usageStatus}
                  </Text>
                </View>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    usageGranted ? 'Manage Usage Access in Android settings' : 'Enable Usage Access in Android settings'
                  }
                  accessibilityState={{ disabled: !usageSupported }}
                  disabled={!usageSupported}
                  style={[styles.actionButton, { backgroundColor: theme.accent, opacity: usageSupported ? 1 : 0.5 }]}
                  onPress={() => {
                    void wellbeing.openPermissionSettings();
                  }}
                  activeOpacity={0.85}
                >
                  <Text style={[styles.actionButtonText, { color: theme.onAccent, fontFamily: FONTS.urbanistBold }]}>
                    {usageGranted ? 'Manage Usage Access' : 'Enable Usage Access'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Sync screen time now"
                  accessibilityState={{ disabled: !usageGranted || isSyncingUsage, busy: isSyncingUsage }}
                  disabled={!usageGranted || isSyncingUsage}
                  style={[
                    styles.actionButton,
                    {
                      backgroundColor: theme.secondarySurface,
                      borderColor: theme.border,
                      borderWidth: 1,
                      opacity: usageGranted ? 1 : 0.5,
                    },
                  ]}
                  onPress={() => {
                    void handleSyncUsage();
                  }}
                  activeOpacity={0.85}
                >
                  {isSyncingUsage ? (
                    <ActivityIndicator size="small" color={theme.text} />
                  ) : (
                    <Text style={[styles.actionButtonText, { color: theme.text, fontFamily: FONTS.urbanistBold }]}>
                      Sync now
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              <View style={[styles.appList, { borderTopColor: theme.border }]}>
                <Text style={[styles.availNote, { color: theme.secondaryText, marginBottom: 4 }]}>
                  Count these apps as distractions:
                </Text>
                {DISTRACTION_APPS.map(({ pkg, label }) => {
                  const checked = distractionPackages.includes(pkg);
                  return (
                    <TouchableOpacity
                      key={pkg}
                      accessibilityRole="switch"
                      accessibilityLabel={`Count ${label} as a distraction`}
                      accessibilityState={{ checked }}
                      style={styles.appRow}
                      onPress={() => toggleDistractionApp(pkg)}
                      activeOpacity={0.85}
                    >
                      <Text style={[styles.appLabel, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                        {label}
                      </Text>
                      <View
                        style={[
                          styles.switchPill,
                          { backgroundColor: checked ? theme.accent : isDark ? '#2F2F33' : '#DDD8CE' },
                        ]}
                      >
                        <View style={[styles.switchKnob, { left: checked ? 22 : 3 }]} />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {(hcStatus.state === 'missing_app' || hcStatus.state === 'needs_update') && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Install or update Health Connect from Play Store"
              style={[
                styles.card,
                styles.cardPadded,
                { backgroundColor: theme.tints.accentTint.bg, borderColor: theme.accent, marginTop: 12 },
              ]}
              onPress={() => {
                void healthConnectService.openInstallOrUpdatePlayStore();
              }}
              activeOpacity={0.85}
            >
              <Text style={[styles.cardTitle, { color: theme.tints.accentTint.text, fontFamily: FONTS.urbanistSemiBold }]}>
                {hcStatus.state === 'missing_app' ? 'Install Health Connect' : 'Update Health Connect'}
              </Text>
              <Text style={[styles.cardDescription, { color: theme.text, marginTop: 4 }]}>
                {hcStatus.reason} Tap to open Google Play Store.
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Disconnect and delete my health data"
            disabled={isDeletingHealth}
            style={[
              styles.card,
              styles.cardPadded,
              {
                backgroundColor: 'rgba(239, 68, 68, 0.09)',
                borderColor: 'rgba(239, 68, 68, 0.35)',
                marginTop: 12,
              },
            ]}
            onPress={async () => {
              setIsDeletingHealth(true);
              try {
                const res = await healthConnectService.disconnectAndDeleteHealthData();
                persistConnectionState('health', false);
                setStatusMessage(res.message);
              } finally {
                setIsDeletingHealth(false);
              }
            }}
            activeOpacity={0.85}
          >
            <Text style={[styles.cardTitle, { color: '#EF4444', fontFamily: FONTS.urbanistSemiBold }]}>
              {isDeletingHealth ? 'Clearing Health Data...' : 'Disconnect and delete my health data'}
            </Text>
            <Text style={[styles.cardDescription, { color: theme.secondaryText, marginTop: 4 }]}>
              Stops Health Connect sync and wipes stored daily sleep, HR, and HRV metrics from your account.
            </Text>
          </TouchableOpacity>

          {calPermInfo?.status === 'blocked' && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Open device settings to enable calendar permission"
              style={[
                styles.card,
                styles.cardPadded,
                { backgroundColor: 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.45)', marginTop: 12 },
              ]}
              onPress={() => {
                void deviceCalendarService.openSystemSettings();
              }}
              activeOpacity={0.85}
            >
              <Text style={[styles.cardTitle, { color: '#FBBF24', fontFamily: FONTS.urbanistSemiBold }]}>
                Calendar Permission Blocked
              </Text>
              <Text style={[styles.cardDescription, { color: theme.text, marginTop: 4 }]}>
                Tap to open Android Settings and allow Calendar access.
              </Text>
            </TouchableOpacity>
          )}

          {/* Two-way Task-to-Calendar Opt-in & Calendar Selector */}
          <View
            style={[
              styles.card,
              { backgroundColor: theme.primarySurface, borderColor: theme.border, marginTop: 16 },
            ]}
          >
            <TouchableOpacity
              accessibilityRole="switch"
              accessibilityLabel="Add my Cadence tasks to my calendar"
              style={styles.cardInner}
              activeOpacity={0.85}
              onPress={handleToggleWriteTasksToCalendar}
            >
              <View style={styles.cardInfo}>
                <Text style={[styles.cardTitle, { color: theme.text, fontFamily: FONTS.urbanistSemiBold }]}>
                  Add my Cadence tasks to my calendar
                </Text>
                <Text style={[styles.cardDescription, { color: theme.secondaryText, fontFamily: FONTS.urbanistRegular }]}>
                  Automatically sync scheduled & edited tasks to your chosen calendar without re-importing them as busy blocks.
                </Text>
              </View>
              <View
                style={[
                  styles.switchPill,
                  {
                    backgroundColor: writeTasksToCal
                      ? theme.accent
                      : isDark
                        ? '#2F2F33'
                        : '#DDD8CE',
                  },
                ]}
              >
                <View style={[styles.switchKnob, { left: writeTasksToCal ? 22 : 3 }]} />
              </View>
            </TouchableOpacity>

            {deviceCalendars.length > 1 && (
              <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.border }}>
                <Text style={[styles.availNote, { color: theme.secondaryText, marginBottom: 8 }]}>
                  Target writable calendar ({deviceCalendars.length} found):
                </Text>
                {deviceCalendars.map((cal) => {
                  const isChosen = selectedCalendarId === cal.id;
                  return (
                    <TouchableOpacity
                      key={cal.id}
                      onPress={() => {
                        void handleSelectDeviceCalendar(cal.id);
                      }}
                      style={{
                        paddingVertical: 8,
                        paddingHorizontal: 10,
                        borderRadius: 10,
                        marginBottom: 6,
                        backgroundColor: isChosen ? theme.secondarySurface : 'transparent',
                        borderWidth: 1,
                        borderColor: isChosen ? theme.accent : theme.border,
                      }}
                    >
                      <Text style={{ color: theme.text, fontSize: 13, fontFamily: FONTS.urbanistSemiBold }}>
                        {isChosen ? '✓ ' : ''}
                        {cal.title} {cal.isPrimary ? '(Primary)' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>

        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: theme.background,
              borderTopColor: theme.border,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <TouchableOpacity
            style={[styles.primaryButton, { backgroundColor: theme.accent }]}
            onPress={handleSaveAndSync}
            disabled={isSyncing}
            activeOpacity={0.88}
          >
            {isSyncing ? (
              <ActivityIndicator size="small" color={theme.onAccent} />
            ) : (
              <Text style={[styles.primaryButtonText, { color: theme.onAccent, fontFamily: FONTS.urbanistBold }]}>
                Save & Sync Sources
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 28) + 8 : 0,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  themeToggle: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
  },
  themeToggleText: { fontSize: 12, fontWeight: '600' },
  scrollView: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  brandLabel: {
    fontSize: 13,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  heading: {
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.5,
    marginBottom: 12,
  },
  subheading: { fontSize: 15, lineHeight: 22, marginBottom: 22 },
  noticeCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  noticeText: { fontSize: 12.5, lineHeight: 18 },
  cardsContainer: { gap: 12 },
  card: { borderRadius: 24, borderWidth: 1, overflow: 'hidden' },
  cardPadded: { paddingHorizontal: 16, paddingVertical: 14 },
  cardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 14,
  },
  badgeCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 16, fontWeight: '600' },
  cardInfo: { flex: 1 },
  cardTitle: { fontSize: 17, fontWeight: '600', marginBottom: 2 },
  cardDescription: { fontSize: 13 },
  availNote: { fontSize: 11, marginTop: 3, opacity: 0.8 },
  switchPill: {
    width: 48,
    height: 28,
    borderRadius: 14,
    position: 'relative',
    justifyContent: 'center',
  },
  switchKnob: {
    position: 'absolute',
    top: 3,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  actionRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 14 },
  actionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  actionButtonText: { fontSize: 14, fontWeight: '700' },
  appList: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 },
  appRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  appLabel: { fontSize: 15 },
  privacyNote: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 18,
    paddingHorizontal: 4,
  },
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  primaryButton: {
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryButtonText: { fontSize: 17, fontWeight: '700', color: '#0A0B0D' },
});
