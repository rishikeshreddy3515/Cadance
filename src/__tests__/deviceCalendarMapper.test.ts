import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCadenceCalendarNotes,
  buildDeviceEventPayloadForTask,
  CADENCE_CALENDAR_MARKER,
  extractCadenceTaskIdFromNotes,
  isCadenceManagedCalendarEvent,
  mapDeviceEventToCalendarEvent,
  selectPreferredDeviceCalendar,
  type DeviceCalendarCandidate,
} from '../utils/deviceCalendarMapper.ts';
import { buildTaskDbUpdatePayload } from '../utils/taskDbMapper.ts';
import type { Task } from '../types/task.ts';

test('Device Calendar Selector: prioritizes owner Google primary calendar over secondary and local', () => {
  const candidates: DeviceCalendarCandidate[] = [
    {
      id: 'local-1',
      title: 'Phone Calendar',
      source: { name: 'Phone', type: 'LOCAL', isLocalAccount: true },
      allowsModifications: true,
      isPrimary: true,
      accessLevel: 'owner',
    },
    {
      id: 'google-readonly',
      title: 'Holidays in India',
      source: { name: 'user@gmail.com', type: 'com.google', isLocalAccount: false },
      ownerAccount: 'holidays@group.v.calendar.google.com',
      allowsModifications: false,
      isPrimary: false,
      accessLevel: 'read',
    },
    {
      id: 'google-secondary',
      title: 'Team Shared',
      source: { name: 'user@gmail.com', type: 'com.google', isLocalAccount: false },
      ownerAccount: 'user@gmail.com',
      allowsModifications: true,
      isPrimary: false,
      accessLevel: 'owner',
    },
    {
      id: 'google-main',
      title: 'user@gmail.com',
      source: { name: 'user@gmail.com', type: 'com.google', isLocalAccount: false },
      ownerAccount: 'user@gmail.com',
      allowsModifications: true,
      isPrimary: true,
      accessLevel: 'owner',
    },
  ];

  const chosen = selectPreferredDeviceCalendar(candidates);
  assert.equal(chosen?.id, 'google-main');

  // Honors user's explicit settings pick when writable
  const explicit = selectPreferredDeviceCalendar(candidates, 'google-secondary');
  assert.equal(explicit?.id, 'google-secondary');

  // Handles empty device calendar list safely
  assert.equal(selectPreferredDeviceCalendar([]), null);
});

test('Loop Prevention: skips events written by Cadence when reading device calendar', () => {
  const sampleTask: Task = {
    id: 'task-42',
    title: 'Write Circadian Engine Docs',
    description: 'Cover DST cases',
    labelIds: [],
    priority: 'high',
    requiredEnergy: 'high',
    estimatedDurationMinutes: 45,
    scheduledStartTime: '2026-11-25T04:00:00.000Z',
    scheduledEndTime: '2026-11-25T04:45:00.000Z',
    isCompleted: false,
    createdAt: '2026-11-25T00:00:00.000Z',
    updatedAt: '2026-11-25T00:00:00.000Z',
  };

  const payload = buildDeviceEventPayloadForTask(sampleTask, 'Asia/Kolkata');
  assert.ok(payload);
  assert.ok(payload.notes.includes(CADENCE_CALENDAR_MARKER));
  assert.equal(extractCadenceTaskIdFromNotes(payload.notes), 'task-42');
  assert.equal(isCadenceManagedCalendarEvent({ notes: payload.notes }), true);

  const mappedBack = mapDeviceEventToCalendarEvent(
    {
      id: 'native-ev-1',
      title: payload.title,
      notes: payload.notes,
      startDate: payload.startDate,
      endDate: payload.endDate,
      allDay: false,
      status: 'confirmed',
    },
    'Asia/Kolkata'
  );
  assert.equal(mappedBack, null);
});

test('Device Event Mapper: skips cancelled events, handles all-day exclusive bounds & recurring occurrences', () => {
  const cancelled = mapDeviceEventToCalendarEvent(
    {
      id: 'ev-cancelled',
      title: 'Cancelled Sync',
      startDate: '2026-11-25T10:00:00.000Z',
      endDate: '2026-11-25T11:00:00.000Z',
      status: 'canceled',
    },
    'Asia/Kolkata'
  );
  assert.equal(cancelled, null);

  // Android exclusive next-day 00:00 endDate for a single-day all-day event on 2026-11-25 in IST
  const allDay = mapDeviceEventToCalendarEvent(
    {
      id: 'ev-allday',
      title: 'Team Offsite Day',
      startDate: '2026-11-24T18:30:00.000Z', // 2026-11-25 00:00 IST
      endDate: '2026-11-25T18:30:00.000Z',   // 2026-11-26 00:00 IST
      allDay: true,
      timeZone: 'Asia/Kolkata',
    },
    'Asia/Kolkata'
  );
  assert.ok(allDay);
  assert.equal(allDay.isAllDay, true);
  assert.equal(allDay.isLocked, true);
  assert.equal(allDay.source, 'device_calendar');
  assert.equal(allDay.startTime, '2026-11-24T18:30:00.000Z');
  assert.ok(allDay.endTime < '2026-11-25T18:30:00.000Z');

  // Two expanded occurrences of the same recurring master event get distinct Cadence IDs
  const occ1 = mapDeviceEventToCalendarEvent(
    {
      id: 'rec-master-9',
      title: 'Weekly Review',
      startDate: '2026-11-25T14:00:00.000Z',
      endDate: '2026-11-25T15:00:00.000Z',
      recurrenceRule: { frequency: 'weekly' },
      originalStartDate: '2026-11-25T14:00:00.000Z',
    },
    'UTC'
  );
  const occ2 = mapDeviceEventToCalendarEvent(
    {
      id: 'rec-master-9',
      title: 'Weekly Review',
      startDate: '2026-12-02T14:00:00.000Z',
      endDate: '2026-12-02T15:00:00.000Z',
      recurrenceRule: { frequency: 'weekly' },
      originalStartDate: '2026-12-02T14:00:00.000Z',
    },
    'UTC'
  );
  assert.ok(occ1 && occ2);
  assert.notEqual(occ1.id, occ2.id);
  assert.ok(buildCadenceCalendarNotes({ id: 't1', title: 'X', labelIds: [], priority: 'low', requiredEnergy: 'low', estimatedDurationMinutes: 15, isCompleted: false, createdAt: '', updatedAt: '' }).includes('[Scheduled]'));

  // DB mapper persists calendarEventId -> calendar_event_id cleanly
  const dbUpdate = buildTaskDbUpdatePayload({ calendarEventId: 'native-ev-55' });
  assert.equal(dbUpdate.calendar_event_id, 'native-ev-55');
});
