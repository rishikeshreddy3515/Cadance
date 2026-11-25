import React, { forwardRef, useMemo } from 'react';
import { StyleSheet, Text, View, TouchableOpacity, Alert } from 'react-native';
import {
  BottomSheetModal,
  BottomSheetView,
  BottomSheetBackdrop,
} from '@gorhom/bottom-sheet';
import { CalendarEvent } from '../../types/calendar';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useTimetableStore } from '../../store/useTimetableStore';
import { useFocusStore } from '../../store/useFocusStore';
import { addMinutesToTime, getDeviceTimezone, utcIsoToLocalParts } from '../../utils/timezone';

interface EventDetailModalProps {
  event: CalendarEvent | null;
  onClose: () => void;
}

export const EventDetailModal = forwardRef<BottomSheetModal, EventDetailModalProps>(
  ({ event, onClose }, ref) => {
    const snapPoints = useMemo(() => ['42%'], []);
    const rescheduleEvent = useCalendarStore((s) => s.rescheduleEvent);
    const calendars = useCalendarStore((s) => s.calendars);

    if (!event) return null;

    const calendar = calendars.find((c) => c.id === event.calendarId);

    const formatTimeDisplay = (isoString: string) => {
      try {
        const timePart = isoString.split('T')[1];
        if (timePart) {
          const [h, m] = timePart.split(':');
          const hour = parseInt(h, 10);
          const ampm = hour >= 12 ? 'PM' : 'AM';
          const hour12 = hour % 12 || 12;
          return `${hour12}:${m} ${ampm}`;
        }
      } catch {
        // fallback
      }
      return isoString;
    };

    const handleShift = (minutes: number) => {
      if (!event) return;
      const parseTimeToMinutes = (t: string) => {
        const timePart = t.split('T')[1] || '09:00:00';
        const [h, m] = timePart.split(':').map(Number);
        return h * 60 + m;
      };

      const formatMinutesToTime = (totalMinutes: number, dateStr: string) => {
        const clamped = Math.max(0, Math.min(24 * 60 - 1, totalMinutes));
        const h = Math.floor(clamped / 60);
        const m = clamped % 60;
        return `${dateStr}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
      };

      const dateStr = event.startTime.split('T')[0];
      const startMin = parseTimeToMinutes(event.startTime);
      const endMin = parseTimeToMinutes(event.endTime);
      const duration = endMin - startMin;

      const newStartMin = startMin + minutes;
      const newEndMin = newStartMin + duration;

      const newStart = formatMinutesToTime(newStartMin, dateStr);
      const newEnd = formatMinutesToTime(newEndMin, dateStr);

      rescheduleEvent(event.id, newStart, newEnd);
      onClose();
    };

    return (
      <BottomSheetModal
        ref={ref}
        index={0}
        snapPoints={snapPoints}
        enablePanDownToClose
        onDismiss={onClose}
        backdropComponent={(props) => (
          <BottomSheetBackdrop
            {...props}
            disappearsOnIndex={-1}
            appearsOnIndex={0}
            opacity={0.6}
          />
        )}
        backgroundStyle={styles.modalBackground}
        handleIndicatorStyle={styles.handleIndicator}
      >
        <BottomSheetView style={styles.contentContainer}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View
              style={[
                styles.calendarTag,
                {
                  borderColor: event.color || '#3B82F6',
                  backgroundColor: `${event.color || '#3B82F6'}22`,
                },
              ]}
            >
              <View
                style={[
                  styles.calendarDot,
                  { backgroundColor: event.color || '#3B82F6' },
                ]}
              />
              <Text style={styles.calendarName}>
                {event.id.startsWith('tt-')
                  ? '🔒 Locked Weekly Class'
                  : calendar?.name || 'Calendar Event'}
              </Text>
            </View>

            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Event Title */}
          <Text style={styles.eventTitle}>{event.title}</Text>

          {/* Time & Location Details */}
          <View style={styles.metaContainer}>
            <View style={styles.metaRow}>
              <Text style={styles.metaIcon}>🕒</Text>
              <Text style={styles.metaText}>
                {formatTimeDisplay(event.startTime)} – {formatTimeDisplay(event.endTime)}
              </Text>
            </View>

            {event.location ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaIcon}>📍</Text>
                <Text style={styles.metaText}>{event.location}</Text>
              </View>
            ) : null}

            {event.description ? (
              <View style={styles.metaRow}>
                <Text style={styles.metaIcon}>📝</Text>
                <Text style={styles.metaDescription}>{event.description}</Text>
              </View>
            ) : null}
          </View>

          {/* Quick Rescheduling or Timetable Class Actions */}
          <View style={styles.actionsContainer}>
            {event.id.startsWith('tt-') ? (
              <>
                <Text style={styles.actionsLabel}>Timetable Class Options</Text>
                <View style={styles.buttonsRow}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => {
                      const clsId = event.metadata?.timetableClassId;
                      const occDate = event.metadata?.occurrenceDate;
                      if (clsId && occDate) {
                        void useTimetableStore.getState().skipOccurrenceDate(clsId, occDate);
                      }
                      onClose();
                    }}
                  >
                    <Text style={styles.actionButtonText}>Skip This Date</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => {
                      const clsId = event.metadata?.timetableClassId;
                      const occDate = event.metadata?.occurrenceDate;
                      const tz = getDeviceTimezone();
                      const sParts = utcIsoToLocalParts(event.startTime, tz);
                      const eParts = utcIsoToLocalParts(event.endTime, tz);
                      if (clsId && occDate && sParts && eParts) {
                        void useTimetableStore.getState().editSingleOccurrence(clsId, occDate, {
                          startTime: addMinutesToTime(sParts.hhmm, 15),
                          endTime: addMinutesToTime(eParts.hhmm, 15),
                        });
                      }
                      onClose();
                    }}
                  >
                    <Text style={styles.actionButtonText}>+15m Today Only</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionButton, { borderColor: '#EF4444' }]}
                    onPress={() => {
                      const clsId = event.metadata?.timetableClassId;
                      if (!clsId) return;
                      Alert.alert(
                        'Delete Recurring Class',
                        `Remove "${event.title}" from your weekly timetable?`,
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete Class',
                            style: 'destructive',
                            onPress: () => {
                              void useTimetableStore.getState().deleteClass(clsId);
                              onClose();
                            },
                          },
                        ]
                      );
                    }}
                  >
                    <Text style={[styles.actionButtonText, { color: '#EF4444' }]}>Delete Class</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.actionsLabel}>Quick Reschedule</Text>
                <View style={styles.buttonsRow}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleShift(-30)}
                  >
                    <Text style={styles.actionButtonText}>− 30 min</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleShift(-15)}
                  >
                    <Text style={styles.actionButtonText}>− 15 min</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleShift(15)}
                  >
                    <Text style={styles.actionButtonText}>+ 15 min</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => handleShift(30)}
                  >
                    <Text style={styles.actionButtonText}>+ 30 min</Text>
                  </TouchableOpacity>
                </View>

                {event.id.startsWith('event-task-') && (
                  <View style={[styles.buttonsRow, { marginTop: 10 }]}>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Start focus on linked task"
                      style={[styles.actionButton, { backgroundColor: '#1F3A2E', borderColor: '#38E1B0' }]}
                      onPress={() => {
                        const taskId = event.id.replace(/^event-task-/, '');
                        const task = useTaskStore.getState().tasks.find((t) => t.id === taskId) || {
                          id: taskId,
                          title: event.title,
                        };
                        onClose();
                        void useFocusStore.getState().startFocus(task);
                      }}
                    >
                      <Text style={[styles.actionButtonText, { color: '#38E1B0' }]}>▶ Focus</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Edit linked task"
                      style={[styles.actionButton, { backgroundColor: '#1F3A2E', borderColor: '#38E1B0' }]}
                      onPress={() => {
                        const taskId = event.id.replace(/^event-task-/, '');
                        const task = useTaskStore.getState().tasks.find((t) => t.id === taskId);
                        onClose();
                        if (task) {
                          useTaskStore.getState().requestEditTask(task);
                        }
                      }}
                    >
                      <Text style={[styles.actionButtonText, { color: '#38E1B0' }]}>Edit Task</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Duplicate linked task"
                      style={styles.actionButton}
                      onPress={() => {
                        const taskId = event.id.replace(/^event-task-/, '');
                        void useTaskStore.getState().duplicateTask(taskId);
                        onClose();
                      }}
                    >
                      <Text style={styles.actionButtonText}>Duplicate</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </>
            )}
          </View>
        </BottomSheetView>
      </BottomSheetModal>
    );
  }
);

EventDetailModal.displayName = 'EventDetailModal';

const styles = StyleSheet.create({
  modalBackground: {
    backgroundColor: '#1E293B',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  handleIndicator: {
    backgroundColor: '#475569',
    width: 40,
  },
  contentContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  calendarTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  calendarDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  calendarName: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '600',
  },
  closeButton: {
    padding: 6,
  },
  closeText: {
    color: '#94A3B8',
    fontSize: 16,
    fontWeight: '700',
  },
  eventTitle: {
    color: '#F8FAFC',
    fontSize: 20,
    fontWeight: '700',
  },
  metaContainer: {
    gap: 8,
    marginVertical: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaIcon: {
    fontSize: 14,
  },
  metaText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '500',
  },
  metaDescription: {
    color: '#94A3B8',
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  actionsContainer: {
    marginTop: 8,
    gap: 8,
  },
  actionsLabel: {
    color: '#64748B',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  buttonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    flex: 1,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '700',
  },
});

