-- Migration: Complete Cadence core tables, strict per-user RLS policies, and performance indexes
-- Covers: profiles, routines, tasks, calendar_events, biometrics_daily_metrics,
--         energy_trends, task_projects, task_labels, user_integrations, ai_replan_logs
-- Uses TEXT primary keys for client-generated task/calendar IDs while binding user_id to auth.users(id)

-- ============================================================================
-- Helper: updated_at auto-maintenance trigger
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. public.profiles (with IANA timezone & onboarding status)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    full_name TEXT,
    avatar_url TEXT,
    theme_mode TEXT NOT NULL DEFAULT 'moonlight' CHECK (theme_mode IN ('moonlight', 'daylight')),
    timezone TEXT NOT NULL DEFAULT 'UTC',
    has_completed_onboarding BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS has_completed_onboarding BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Profiles: users can select own" ON public.profiles;
CREATE POLICY "Profiles: users can select own"
    ON public.profiles FOR SELECT TO authenticated
    USING (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles: users can insert own" ON public.profiles;
CREATE POLICY "Profiles: users can insert own"
    ON public.profiles FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles: users can update own" ON public.profiles;
CREATE POLICY "Profiles: users can update own"
    ON public.profiles FOR UPDATE TO authenticated
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Profiles: users can delete own" ON public.profiles;
CREATE POLICY "Profiles: users can delete own"
    ON public.profiles FOR DELETE TO authenticated
    USING (auth.uid() = id);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. public.routines (strictly 1 primary routine row per user)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.routines (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Personalized Circadian Routine',
    chronotype TEXT NOT NULL DEFAULT 'MODERATE' CHECK (chronotype IN ('EARLY_BIRD', 'MODERATE', 'NIGHT_OWL')),
    wake_time TIME NOT NULL DEFAULT '06:30:00',
    sleep_time TIME NOT NULL DEFAULT '22:30:00',
    wind_down_time TIME NOT NULL DEFAULT '21:30:00',
    peak_start TIME NOT NULL DEFAULT '08:30:00',
    peak_end TIME NOT NULL DEFAULT '11:00:00',
    slump_start TIME NOT NULL DEFAULT '13:00:00',
    slump_end TIME NOT NULL DEFAULT '15:30:00',
    caffeine_cutoff TIME NOT NULL DEFAULT '14:00:00',
    second_wind_start TIME NOT NULL DEFAULT '16:30:00',
    second_wind_end TIME NOT NULL DEFAULT '18:00:00',
    target_sleep_hours NUMERIC(4,2) NOT NULL DEFAULT 8.0,
    morning_routine_minutes INTEGER NOT NULL DEFAULT 45,
    evening_wind_down_minutes INTEGER NOT NULL DEFAULT 60,
    caffeine_cutoff_hours_before_sleep NUMERIC(4,2) NOT NULL DEFAULT 9.0,
    selected_boosters TEXT[] NOT NULL DEFAULT ARRAY['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'],
    is_default BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT routines_user_id_unique UNIQUE (user_id)
);

ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS chronotype TEXT NOT NULL DEFAULT 'MODERATE';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS sleep_time TIME NOT NULL DEFAULT '22:30:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS wind_down_time TIME NOT NULL DEFAULT '21:30:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS peak_start TIME NOT NULL DEFAULT '08:30:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS peak_end TIME NOT NULL DEFAULT '11:00:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS slump_start TIME NOT NULL DEFAULT '13:00:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS slump_end TIME NOT NULL DEFAULT '15:30:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS caffeine_cutoff TIME NOT NULL DEFAULT '14:00:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS second_wind_start TIME NOT NULL DEFAULT '16:30:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS second_wind_end TIME NOT NULL DEFAULT '18:00:00';
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS target_sleep_hours NUMERIC(4,2) NOT NULL DEFAULT 8.0;
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS morning_routine_minutes INTEGER NOT NULL DEFAULT 45;
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS evening_wind_down_minutes INTEGER NOT NULL DEFAULT 60;
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS caffeine_cutoff_hours_before_sleep NUMERIC(4,2) NOT NULL DEFAULT 9.0;
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS selected_boosters TEXT[] NOT NULL DEFAULT ARRAY['CAFFEINE', 'SUNLIGHT', 'POWER_NAP'];
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.routines ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT 'Personalized Circadian Routine';

CREATE INDEX IF NOT EXISTS idx_routines_user_id ON public.routines(user_id);

ALTER TABLE public.routines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Routines: users manage own" ON public.routines;
CREATE POLICY "Routines: users manage own"
    ON public.routines FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_routines_updated_at ON public.routines;
CREATE TRIGGER trg_routines_updated_at
    BEFORE UPDATE ON public.routines
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. public.task_projects & public.task_labels (strict user_id isolation)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.task_projects (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#3B82F6',
    icon TEXT DEFAULT 'briefcase',
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_task_projects_user_id ON public.task_projects(user_id);
ALTER TABLE public.task_projects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "TaskProjects: users manage own" ON public.task_projects;
CREATE POLICY "TaskProjects: users manage own"
    ON public.task_projects FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.task_labels (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#64748B',
    priority TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_task_labels_user_id ON public.task_labels(user_id);
ALTER TABLE public.task_labels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "TaskLabels: users manage own" ON public.task_labels;
CREATE POLICY "TaskLabels: users manage own"
    ON public.task_labels FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 4. public.tasks (UTC timestamptz scheduling + priority/category metadata)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tasks (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    project_id TEXT DEFAULT 'proj-work',
    label_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    priority TEXT NOT NULL DEFAULT 'Medium',
    required_energy TEXT NOT NULL DEFAULT 'medium' CHECK (required_energy IN ('high', 'medium', 'low')),
    duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes >= 5 AND duration_minutes <= 1440),
    estimated_duration_minutes INTEGER NOT NULL DEFAULT 30,
    actual_minutes INTEGER,
    task_category TEXT NOT NULL DEFAULT 'deep_work',
    is_in_peak_window BOOLEAN NOT NULL DEFAULT false,
    is_completed BOOLEAN NOT NULL DEFAULT false,
    due_date DATE,
    due_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    scheduled_event_id TEXT,
    scheduled_start TIMESTAMPTZ,
    scheduled_end TIMESTAMPTZ,
    parent_task_id TEXT,
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai', 'google_tasks')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS project_id TEXT DEFAULT 'proj-work';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS label_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS required_energy TEXT NOT NULL DEFAULT 'medium';
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS estimated_duration_minutes INTEGER NOT NULL DEFAULT 30;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS actual_minutes INTEGER;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS is_in_peak_window BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS due_date DATE;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS scheduled_event_id TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS parent_task_id TEXT;
ALTER TABLE public.tasks ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'manual';

CREATE INDEX IF NOT EXISTS idx_tasks_user_scheduled_start
    ON public.tasks(user_id, scheduled_start);
CREATE INDEX IF NOT EXISTS idx_tasks_user_active_created
    ON public.tasks(user_id, is_completed, created_at DESC);

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Tasks: users manage own" ON public.tasks;
CREATE POLICY "Tasks: users manage own"
    ON public.tasks FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
    BEFORE UPDATE ON public.tasks
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. public.calendar_events (UTC timestamptz + calendar filtering)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.calendar_events (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    calendar_id TEXT NOT NULL DEFAULT 'cal-work',
    external_id TEXT,
    source TEXT NOT NULL DEFAULT 'internal' CHECK (source IN ('internal', 'google_calendar', 'todoist')),
    title TEXT NOT NULL,
    description TEXT,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    is_all_day BOOLEAN NOT NULL DEFAULT false,
    category TEXT NOT NULL DEFAULT 'deep_work',
    color TEXT,
    location TEXT,
    is_locked BOOLEAN NOT NULL DEFAULT false,
    recurrence_rule JSONB,
    recurrence_id TEXT,
    metadata JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_user_start
    ON public.calendar_events(user_id, start_time);

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "CalendarEvents: users manage own" ON public.calendar_events;
CREATE POLICY "CalendarEvents: users manage own"
    ON public.calendar_events FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_calendar_events_updated_at ON public.calendar_events;
CREATE TRIGGER trg_calendar_events_updated_at
    BEFORE UPDATE ON public.calendar_events
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. public.biometrics_daily_metrics (measured telemetry only)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.biometrics_daily_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    sleep_hours NUMERIC(4,2),
    hrv_ms INTEGER,
    resting_hr_bpm INTEGER,
    readiness_score INTEGER CHECK (readiness_score IS NULL OR (readiness_score >= 0 AND readiness_score <= 100)),
    source TEXT NOT NULL DEFAULT 'measured' CHECK (source IN ('measured', 'estimated', 'unavailable')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT biometrics_user_date_unique UNIQUE (user_id, date)
);

ALTER TABLE public.biometrics_daily_metrics ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'measured';

CREATE INDEX IF NOT EXISTS idx_biometrics_user_date
    ON public.biometrics_daily_metrics(user_id, date);

ALTER TABLE public.biometrics_daily_metrics ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Biometrics: users manage own" ON public.biometrics_daily_metrics;
CREATE POLICY "Biometrics: users manage own"
    ON public.biometrics_daily_metrics FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_biometrics_updated_at ON public.biometrics_daily_metrics;
CREATE TRIGGER trg_biometrics_updated_at
    BEFORE UPDATE ON public.biometrics_daily_metrics
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. public.energy_trends (cached curve snapshots scoped by user_id)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.energy_trends (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    curve_points JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT energy_trends_user_date_unique UNIQUE (user_id, date)
);

CREATE INDEX IF NOT EXISTS idx_energy_trends_user_date ON public.energy_trends(user_id, date);
ALTER TABLE public.energy_trends ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "EnergyTrends: users manage own" ON public.energy_trends;
CREATE POLICY "EnergyTrends: users manage own"
    ON public.energy_trends FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 8. public.user_integrations & public.ai_replan_logs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('health_connect', 'google_calendar', 'todoist', 'glucose_sensor')),
    is_connected BOOLEAN NOT NULL DEFAULT false,
    expires_at TIMESTAMPTZ,
    metadata JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT user_integrations_unique UNIQUE (user_id, provider)
);

ALTER TABLE public.user_integrations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "UserIntegrations: users manage own" ON public.user_integrations;
CREATE POLICY "UserIntegrations: users manage own"
    ON public.user_integrations FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.ai_replan_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    trigger_reason TEXT NOT NULL,
    original_schedule_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    suggested_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
    applied_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_replan_logs_user_created ON public.ai_replan_logs(user_id, created_at DESC);
ALTER TABLE public.ai_replan_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "AiReplanLogs: users manage own" ON public.ai_replan_logs;
CREATE POLICY "AiReplanLogs: users manage own"
    ON public.ai_replan_logs FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
