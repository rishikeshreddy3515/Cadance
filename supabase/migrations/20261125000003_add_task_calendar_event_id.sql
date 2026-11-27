-- Phase 3: Device Calendar two-way sync mapping (`calendar_event_id` on `public.tasks`)
-- and `'device_calendar'` source support on `public.calendar_events`

ALTER TABLE public.tasks
    ADD COLUMN IF NOT EXISTS calendar_event_id TEXT;

CREATE INDEX IF NOT EXISTS idx_tasks_user_calendar_event_id
    ON public.tasks(user_id, calendar_event_id)
    WHERE calendar_event_id IS NOT NULL;

ALTER TABLE public.calendar_events
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'internal';

ALTER TABLE public.calendar_events
    DROP CONSTRAINT IF EXISTS calendar_events_source_check;

ALTER TABLE public.calendar_events
    ADD CONSTRAINT calendar_events_source_check
    CHECK (source IN ('internal', 'device_calendar', 'google_calendar', 'todoist'));
