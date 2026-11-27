import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ActivityIndicator, BackHandler, AppState } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import * as Notifications from 'expo-notifications';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import {
  useFonts,
  Urbanist_300Light,
  Urbanist_400Regular,
  Urbanist_500Medium,
  Urbanist_600SemiBold,
  Urbanist_700Bold,
} from '@expo-google-fonts/urbanist';
import {
  Doto_400Regular,
  Doto_600SemiBold,
  Doto_700Bold,
} from '@expo-google-fonts/doto';

import { useAuthStore } from './src/store/useAuthStore';
import { useSystemStore } from './src/store/useSystemStore';
import { useEnergyStore, registerEnergyLifecycleHooks } from './src/store/useEnergyStore';
import { useTaskStore, registerTaskLifecycleHooks } from './src/store/useTaskStore';
import { useCalendarStore } from './src/store/useCalendarStore';
import { useTimetableStore } from './src/store/useTimetableStore';
import { useNotificationStore } from './src/store/useNotificationStore';
import { useFocusStore } from './src/store/useFocusStore';
import { deviceCalendarService } from './src/services/deviceCalendar';
import { useTheme } from './src/theme/useTheme';
import { STORAGE_KEYS, storage } from './src/utils/storage';
import { getDeviceTimezone } from './src/utils/timezone';
import { NavTab } from './src/navigation/CadenceTabBar';
import { ErrorBoundary } from './src/components/common/ErrorBoundary';
import { SafeAreaProvider } from './src/components/common/SafeArea';
import { supabase, getAuthenticatedSupabaseUser } from './src/api/supabaseClient';

// Screens
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { ConnectScreen } from './src/screens/ConnectScreen';
import { TodayScreen } from './src/screens/TodayScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { NewTaskScreen } from './src/screens/NewTaskScreen';
import { ReplanScreen } from './src/screens/ReplanScreen';
import { EnergyStatusScreen } from './src/screens/EnergyStatusScreen';
import { CircadianRhythmScreen } from './src/screens/CircadianRhythmScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { AuthScreen } from './src/screens/AuthScreen';

// AI Trigger Modal & Global Undo Snackbar
import { AskCadenceModal } from './src/components/ai/AskCadenceModal';
import { UndoDeleteSnackbar } from './src/components/common/UndoDeleteSnackbar';
import { FocusSessionModal } from './src/components/focus/FocusSessionModal';
import type { Task } from './src/types/task';

WebBrowser.maybeCompleteAuthSession();

export default function App() {
  const { theme, isDark } = useTheme();
  const initializeAuth = useAuthStore((s) => s.initialize);
  const authUser = useAuthStore((s) => s.user);
  const authIsGuest = useAuthStore((s) => s.profile?.isGuest ?? true);
  const hydrateSystem = useSystemStore((s) => s.hydrate);
  const setCurrentRouteName = useSystemStore((s) => s.setCurrentRouteName);
  const hydrateEnergy = useEnergyStore((s) => s.hydrate);
  const hydrateTasks = useTaskStore((s) => s.hydrate);
  const editingTaskRequest = useTaskStore((s) => s.editingTaskRequest);
  const requestEditTask = useTaskStore((s) => s.requestEditTask);
  const hydrateCalendar = useCalendarStore((s) => s.hydrate);
  const hydrateTimetable = useTimetableStore((s) => s.hydrate);
  const hydrateNotifications = useNotificationStore((s) => s.hydrate);
  const replanNotifications = useNotificationStore((s) => s.replanAll);
  const hydrateFocus = useFocusStore((s) => s.hydrate);

  const [fontsLoaded] = useFonts({
    Urbanist_300Light,
    Urbanist_400Regular,
    Urbanist_500Medium,
    Urbanist_600SemiBold,
    Urbanist_700Bold,
    Doto_400Regular,
    Doto_600SemiBold,
    Doto_700Bold,
  });

  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean | null>(null);
  const [currentTab, setCurrentTab] = useState<NavTab>('Today');
  const [showCircadianDetail, setShowCircadianDetail] = useState(false);
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [showNewTaskModal, setShowNewTaskModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showReplanModal, setShowReplanModal] = useState(false);
  const [replanReason, setReplanReason] = useState<string | undefined>(undefined);
  const [showAiModal, setShowAiModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  // Android hardware Back button dismissal across overlay stack
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showAuthModal) {
        setShowAuthModal(false);
        return true;
      }
      if (showAiModal) {
        setShowAiModal(false);
        return true;
      }
      if (showConnectModal) {
        setShowConnectModal(false);
        return true;
      }
      if (showReplanModal) {
        setShowReplanModal(false);
        setReplanReason(undefined);
        return true;
      }
      if (showNewTaskModal) {
        setShowNewTaskModal(false);
        setEditingTask(null);
        return true;
      }
      if (currentTab === 'Energy' && showCircadianDetail) {
        setShowCircadianDetail(false);
        return true;
      }
      if (hasCompletedOnboarding && currentTab !== 'Today') {
        setCurrentTab('Today');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [
    showAuthModal,
    showAiModal,
    showConnectModal,
    showReplanModal,
    showNewTaskModal,
    currentTab,
    showCircadianDetail,
    hasCompletedOnboarding,
  ]);

  useEffect(() => {
    if (editingTaskRequest) {
      setEditingTask(editingTaskRequest);
      setShowNewTaskModal(true);
      requestEditTask(null);
    }
  }, [editingTaskRequest, requestEditTask]);

  // If deep link or OTP auth finishes in background while Auth overlay is open, sync cleanly
  useEffect(() => {
    if (showAuthModal && authUser && !authIsGuest && authUser.id !== 'guest-user-12345') {
      setShowAuthModal(false);
      void Promise.all([
        useEnergyStore.getState().fetchRoutine(authUser.id),
        useEnergyStore.getState().fetchDailyBiometrics(),
        useTaskStore.getState().fetchTasks(),
        useCalendarStore.getState().fetchCalendarData(),
        useTimetableStore.getState().fetchClasses(),
      ]).then(() => replanNotifications());
    }
  }, [showAuthModal, authUser, authIsGuest]);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe: (() => void) | undefined;

    const bootApp = async () => {
      try {
        registerTaskLifecycleHooks({
          onTaskSaved: async (savedTask) => {
            const syncRes = await deviceCalendarService.upsertTaskEvent(savedTask);
            if (syncRes.changed) {
              await useTaskStore.getState().updateTask(savedTask.id, {
                calendarEventId: syncRes.calendarEventId ?? undefined,
                calendar_event_id: syncRes.calendarEventId ?? undefined,
              });
            }
            void replanNotifications();
          },
          onTaskDeleted: async (deletedTask) => {
            await deviceCalendarService.deleteEventById(deletedTask.calendarEventId);
            void replanNotifications();
          },
        });

        registerEnergyLifecycleHooks({
          onRoutineSaved: () => {
            void replanNotifications();
          },
        });

        // Initialize auth session FIRST to avoid guest/authenticated data races
        unsubscribe = await initializeAuth();

        await Promise.all([
          hydrateSystem(),
          hydrateEnergy(),
          hydrateTasks(),
          hydrateCalendar(),
          hydrateTimetable(),
          hydrateFocus(),
        ]);

        await hydrateNotifications();

        const localDone = await storage.get<boolean>(STORAGE_KEYS.hasCompletedOnboarding);
        let finalOnboardingDone = Boolean(localDone);

        const realUser = await getAuthenticatedSupabaseUser();
        if (realUser) {
          const { data: profileData } = await supabase
            .from('profiles')
            .select('has_completed_onboarding')
            .eq('id', realUser.id)
            .maybeSingle();

          if (profileData && profileData.has_completed_onboarding !== undefined) {
            finalOnboardingDone = Boolean(profileData.has_completed_onboarding);
            await storage.set(STORAGE_KEYS.hasCompletedOnboarding, finalOnboardingDone);
          }
        }

        if (isMounted) {
          setHasCompletedOnboarding(finalOnboardingDone);
        }
      } catch {
        if (isMounted) {
          setHasCompletedOnboarding(false);
        }
      }
    };

    bootApp();

    return () => {
      isMounted = false;
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [
    initializeAuth,
    hydrateSystem,
    hydrateEnergy,
    hydrateTasks,
    hydrateCalendar,
    hydrateTimetable,
    hydrateNotifications,
    hydrateFocus,
    replanNotifications,
  ]);

  useEffect(() => {
    let lastTz = getDeviceTimezone();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        const nextTz = getDeviceTimezone();
        if (nextTz !== lastTz) {
          lastTz = nextTz;
        }
        void getAuthenticatedSupabaseUser().then((realUser) => {
          if (realUser) {
            return useEnergyStore.getState().fetchRoutine(realUser.id);
          }
          return undefined;
        });
        void replanNotifications();
      }
    });

    const respSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const targetScreen = response.notification.request.content.data?.screen;
      if (targetScreen === 'Energy' || targetScreen === 'Today' || targetScreen === 'Tasks') {
        setCurrentTab(targetScreen);
      }
    });

    return () => {
      appSub.remove();
      respSub.remove();
    };
  }, [replanNotifications]);

  useEffect(() => {
    if (hasCompletedOnboarding) {
      if (showAuthModal) setCurrentRouteName('Auth');
      else if (showConnectModal) setCurrentRouteName('Connect');
      else if (showNewTaskModal) setCurrentRouteName('NewTask');
      else if (showReplanModal) setCurrentRouteName('Replan');
      else if (currentTab === 'Energy' && showCircadianDetail) setCurrentRouteName('CircadianRhythm');
      else setCurrentRouteName(currentTab);
    } else {
      setCurrentRouteName('Onboarding');
    }
  }, [
    hasCompletedOnboarding,
    currentTab,
    showCircadianDetail,
    showConnectModal,
    showNewTaskModal,
    showReplanModal,
    showAuthModal,
    setCurrentRouteName,
  ]);

  const handleFinishOnboarding = () => {
    storage.set(STORAGE_KEYS.hasCompletedOnboarding, true);
    setHasCompletedOnboarding(true);
    useEnergyStore.getState().fetchRoutine();
    useEnergyStore.getState().fetchDailyBiometrics();
    useTaskStore.getState().fetchTasks();
    useCalendarStore.getState().fetchCalendarData();
  };

  const handleResetOnboarding = () => {
    storage.set(STORAGE_KEYS.hasCompletedOnboarding, false);
    setHasCompletedOnboarding(false);
    setCurrentTab('Today');
    setShowCircadianDetail(false);
    setShowConnectModal(false);
    setShowNewTaskModal(false);
    setShowReplanModal(false);
  };

  const handleTabChange = (tab: NavTab) => {
    if (tab !== 'Energy') {
      setShowCircadianDetail(false);
    }
    setCurrentTab(tab);
  };

  const handleOpenEnergyCurve = () => {
    setCurrentTab('Energy');
    setShowCircadianDetail(true);
  };

  if (!fontsLoaded || hasCompletedOnboarding === null) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primaryOlive} />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <GestureHandlerRootView style={[styles.rootContainer, { backgroundColor: theme.background }]}>
        <BottomSheetModalProvider>
          <StatusBar style={isDark ? 'light' : 'dark'} />

          {!hasCompletedOnboarding ? (
            <View style={styles.appContainer}>
              <OnboardingScreen
                onComplete={handleFinishOnboarding}
                onOpenAuth={() => setShowAuthModal(true)}
              />
              {showAuthModal && (
                <View style={StyleSheet.absoluteFill}>
                  <AuthScreen
                    onAuthSuccess={(completed) => {
                      setShowAuthModal(false);
                      setHasCompletedOnboarding(completed);
                      useEnergyStore.getState().fetchRoutine();
                      useEnergyStore.getState().fetchDailyBiometrics();
                      useTaskStore.getState().fetchTasks();
                      useCalendarStore.getState().fetchCalendarData();
                      if (completed) {
                        setCurrentTab('Today');
                      }
                    }}
                    onClose={() => setShowAuthModal(false)}
                  />
                </View>
              )}
            </View>
          ) : (
            <View style={styles.appContainer}>
              {/* Screen 2: Today Dashboard */}
              {currentTab === 'Today' && (
                <TodayScreen
                  onNavigateTab={handleTabChange}
                  onOpenEnergyCurve={handleOpenEnergyCurve}
                  onOpenConnect={() => setShowConnectModal(true)}
                  onAddTask={() => {
                    setEditingTask(null);
                    setShowNewTaskModal(true);
                  }}
                  onEditTask={(task) => {
                    setEditingTask(task);
                    setShowNewTaskModal(true);
                  }}
                  onReplan={(reason) => {
                    setReplanReason(reason);
                    setShowReplanModal(true);
                  }}
                  onViewTasks={() => handleTabChange('Tasks')}
                  onResetOnboarding={handleResetOnboarding}
                  onLongPressAi={() => setShowAiModal(true)}
                />
              )}

              {/* Screen 6: Tasks & Backlog */}
              {currentTab === 'Tasks' && (
                <TasksScreen
                  onAddTask={() => {
                    setEditingTask(null);
                    setShowNewTaskModal(true);
                  }}
                  onEditTask={(task) => {
                    setEditingTask(task);
                    setShowNewTaskModal(true);
                  }}
                  onNavigateTab={handleTabChange}
                  onLongPressAi={() => setShowAiModal(true)}
                />
              )}

              {/* Screen 7: Energy Status & Circadian Wave Detail */}
              {currentTab === 'Energy' && !showCircadianDetail && (
                <EnergyStatusScreen
                  onOpenCircadianRhythm={() => setShowCircadianDetail(true)}
                  onNavigateTab={handleTabChange}
                  onLongPressAi={() => setShowAiModal(true)}
                />
              )}

              {currentTab === 'Energy' && showCircadianDetail && (
                <CircadianRhythmScreen
                  onBack={() => setShowCircadianDetail(false)}
                  onNavigateTab={handleTabChange}
                  onLongPressAi={() => setShowAiModal(true)}
                />
              )}

              {/* Screen 8: Profile & Circadian Customization */}
              {currentTab === 'Profile' && (
                <ProfileScreen
                  onNavigateTab={handleTabChange}
                  onLongPressAi={() => setShowAiModal(true)}
                  onOpenAuth={() => setShowAuthModal(true)}
                  onOpenConnect={() => setShowConnectModal(true)}
                  onResetOnboarding={handleResetOnboarding}
                />
              )}

              {/* Device Connections Overlay */}
              {showConnectModal && (
                <View style={StyleSheet.absoluteFill}>
                  <ConnectScreen onComplete={() => setShowConnectModal(false)} />
                </View>
              )}

              {/* Screen 3: New / Edit Task Modal */}
              {showNewTaskModal && (
                <View style={StyleSheet.absoluteFill}>
                  <NewTaskScreen
                    editingTask={editingTask}
                    onClose={() => {
                      setShowNewTaskModal(false);
                      setEditingTask(null);
                    }}
                    onScheduled={() => {
                      setShowNewTaskModal(false);
                      setEditingTask(null);
                    }}
                  />
                </View>
              )}

              {/* Global Undo Delete Task Snackbar & Focus Session Overlay */}
              <UndoDeleteSnackbar />
              <FocusSessionModal />

              {/* Screen 4: AI Replan Modal */}
              {showReplanModal && (
                <View style={StyleSheet.absoluteFill}>
                  <ReplanScreen
                    slipReason={replanReason || 'Schedule running 30 min behind'}
                    onClose={() => {
                      setShowReplanModal(false);
                      setReplanReason(undefined);
                    }}
                    onApplyReplan={() => {
                      setShowReplanModal(false);
                      setReplanReason(undefined);
                    }}
                  />
                </View>
              )}

              {/* Ask Cadence AI Bottom Sheet Modal */}
              <AskCadenceModal
                visible={showAiModal}
                onClose={() => setShowAiModal(false)}
                onReplanRequested={(reason) => {
                  setReplanReason(reason);
                  setShowReplanModal(true);
                }}
              />

              {/* Auth Modal Overlay */}
              {showAuthModal && (
                <View style={StyleSheet.absoluteFill}>
                  <AuthScreen
                    onAuthSuccess={(completed) => {
                      setShowAuthModal(false);
                      setHasCompletedOnboarding(completed);
                      useEnergyStore.getState().fetchRoutine();
                      useEnergyStore.getState().fetchDailyBiometrics();
                      useTaskStore.getState().fetchTasks();
                      useCalendarStore.getState().fetchCalendarData();
                      if (completed) {
                        setCurrentTab('Today');
                      }
                    }}
                    onClose={() => setShowAuthModal(false)}
                  />
                </View>
              )}
            </View>
          )}
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  rootContainer: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appContainer: {
    flex: 1,
  },
});
