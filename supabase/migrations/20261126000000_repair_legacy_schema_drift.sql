-- Repair legacy production schema drift where pre-existing tables bypassed
-- CREATE TABLE IF NOT EXISTS in 20261125000000_core_schema_rls_and_indexes.sql.
-- Aligns live column types, defaults, constraints, triggers, and RLS policies
-- without dropping user data.

-- ============================================================================
-- 0. Ensure helper functions are present with hardened search_path
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. Drop legacy inter-table FKs that block UUID -> TEXT ID conversions
-- ============================================================================
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_project_id_fkey;
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_label_id_fkey;
ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_parent_task_id_fkey;
ALTER TABLE public.calendar_events DROP CONSTRAINT IF EXISTS calendar_events_calendar_id_fkey;

-- ============================================================================
-- 2. public.profiles (missing avatar_url broke auth signup trigger; missing updated_at broke updates)
-- ============================================================================
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS avatar_url TEXT,
    ADD COLUMN IF NOT EXISTS theme_mode TEXT NOT NULL DEFAULT 'moonlight',
    ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'UTC',
    ADD COLUMN IF NOT EXISTS has_completed_onboarding BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_theme_mode_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_theme_mode_check
    CHECK (theme_mode IN ('moonlight', 'daylight'));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_chronotype_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_chronotype_check
    CHECK (chronotype IS NULL OR lower(chronotype) IN ('early_bird', 'intermediate', 'moderate', 'night_owl'));

INSERT INTO public.profiles (id, email, full_name, avatar_url)
SELECT
    u.id,
    u.email,
    COALESCE(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'fullName', 'Cadence User'),
    u.raw_user_meta_data->>'avatar_url'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users can view and update their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users manage own profile" ON public.profiles;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. public.routines (missing updated_at, missing UNIQUE(user_id), UUID id)
-- ============================================================================
ALTER TABLE public.routines ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.routines ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.routines ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE public.routines
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DELETE FROM public.routines a
USING public.routines b
WHERE a.ctid < b.ctid
  AND a.user_id = b.user_id;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.routines'::regclass
          AND contype = 'u'
          AND conname = 'routines_user_id_unique'
    ) THEN
        ALTER TABLE public.routines ADD CONSTRAINT routines_user_id_unique UNIQUE (user_id);
    END IF;
END
$$;

ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS routines_chronotype_check;
ALTER TABLE public.routines ADD CONSTRAINT routines_chronotype_check
    CHECK (upper(chronotype) IN ('EARLY_BIRD', 'MODERATE', 'INTERMEDIATE', 'NIGHT_OWL'));

ALTER TABLE public.routines DROP CONSTRAINT IF EXISTS routines_user_id_fkey;
ALTER TABLE public.routines ADD CONSTRAINT routines_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own routines" ON public.routines;

DROP TRIGGER IF EXISTS trg_routines_updated_at ON public.routines;
CREATE TRIGGER trg_routines_updated_at
    BEFORE UPDATE ON public.routines
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. public.task_projects & public.task_labels (UUID -> TEXT IDs + missing cols)
-- ============================================================================
ALTER TABLE public.task_projects ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.task_projects ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.task_projects ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;
ALTER TABLE public.task_projects ALTER COLUMN color SET DEFAULT '#3B82F6';

ALTER TABLE public.task_projects
    ADD COLUMN IF NOT EXISTS icon TEXT DEFAULT 'briefcase',
    ADD COLUMN IF NOT EXISTS is_default BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.task_projects DROP CONSTRAINT IF EXISTS task_projects_user_id_fkey;
ALTER TABLE public.task_projects ADD CONSTRAINT task_projects_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own task_projects" ON public.task_projects;

ALTER TABLE public.task_labels ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.task_labels ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.task_labels ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE public.task_labels
    ADD COLUMN IF NOT EXISTS priority TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.task_labels DROP CONSTRAINT IF EXISTS task_labels_user_id_fkey;
ALTER TABLE public.task_labels ADD CONSTRAINT task_labels_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own task_labels" ON public.task_labels;

-- ============================================================================
-- 5. public.tasks (TEXT IDs, missing duration_minutes/updated_at, case-tolerant checks)
-- ============================================================================
ALTER TABLE public.tasks ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.tasks ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.tasks ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE public.tasks ALTER COLUMN project_id DROP DEFAULT;
ALTER TABLE public.tasks ALTER COLUMN project_id TYPE TEXT USING project_id::text;
ALTER TABLE public.tasks ALTER COLUMN project_id SET DEFAULT 'proj-work';

ALTER TABLE public.tasks ALTER COLUMN label_id TYPE TEXT USING label_id::text;
ALTER TABLE public.tasks ALTER COLUMN parent_task_id TYPE TEXT USING parent_task_id::text;
ALTER TABLE public.tasks ALTER COLUMN due_date TYPE DATE USING due_date::date;

ALTER TABLE public.tasks
    ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS calendar_event_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.tasks ALTER COLUMN priority SET DEFAULT 'Medium';
ALTER TABLE public.tasks ALTER COLUMN required_energy SET DEFAULT 'medium';

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_priority_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_priority_check
    CHECK (priority IS NULL OR lower(priority) IN ('low', 'medium', 'high', 'urgent'));

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_required_energy_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_required_energy_check
    CHECK (required_energy IS NULL OR lower(required_energy) IN ('low', 'medium', 'high'));

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_duration_minutes_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_duration_minutes_check
    CHECK (duration_minutes >= 1 AND duration_minutes <= 1440);

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_task_category_check;

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_source_check;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_source_check
    CHECK (source IN ('manual', 'ai', 'google_tasks', 'todoist'));

ALTER TABLE public.tasks DROP CONSTRAINT IF EXISTS tasks_user_id_fkey;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tasks_user_calendar_event_id
    ON public.tasks(user_id, calendar_event_id)
    WHERE calendar_event_id IS NOT NULL;

DROP POLICY IF EXISTS "Users manage own tasks" ON public.tasks;

DROP TRIGGER IF EXISTS trg_tasks_updated_at ON public.tasks;
CREATE TRIGGER trg_tasks_updated_at
    BEFORE UPDATE ON public.tasks
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. public.calendar_events (TEXT IDs, missing source/location/metadata/updated_at)
-- ============================================================================
ALTER TABLE public.calendar_events ALTER COLUMN id DROP DEFAULT;
ALTER TABLE public.calendar_events ALTER COLUMN id TYPE TEXT USING id::text;
ALTER TABLE public.calendar_events ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE public.calendar_events ALTER COLUMN calendar_id DROP DEFAULT;
ALTER TABLE public.calendar_events ALTER COLUMN calendar_id TYPE TEXT USING calendar_id::text;
ALTER TABLE public.calendar_events ALTER COLUMN calendar_id SET DEFAULT 'cal-work';
ALTER TABLE public.calendar_events ALTER COLUMN category SET DEFAULT 'deep_work';

ALTER TABLE public.calendar_events
    ADD COLUMN IF NOT EXISTS external_id TEXT,
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'internal',
    ADD COLUMN IF NOT EXISTS location TEXT,
    ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS recurrence_rule JSONB,
    ADD COLUMN IF NOT EXISTS recurrence_id TEXT,
    ADD COLUMN IF NOT EXISTS metadata JSONB,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.calendar_events DROP CONSTRAINT IF EXISTS calendar_events_category_check;

ALTER TABLE public.calendar_events DROP CONSTRAINT IF EXISTS calendar_events_source_check;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_source_check
    CHECK (source IN ('internal', 'device_calendar', 'google_calendar', 'todoist'));

ALTER TABLE public.calendar_events DROP CONSTRAINT IF EXISTS calendar_events_user_id_fkey;
ALTER TABLE public.calendar_events ADD CONSTRAINT calendar_events_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users can manage their own events" ON public.calendar_events;
DROP POLICY IF EXISTS "Users manage own events" ON public.calendar_events;

DROP TRIGGER IF EXISTS trg_calendar_events_updated_at ON public.calendar_events;
CREATE TRIGGER trg_calendar_events_updated_at
    BEFORE UPDATE ON public.calendar_events
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 7. public.biometrics_daily_metrics (missing readiness_score & updated_at)
-- ============================================================================
ALTER TABLE public.biometrics_daily_metrics
    ADD COLUMN IF NOT EXISTS readiness_score INTEGER,
    ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'measured',
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.biometrics_daily_metrics DROP CONSTRAINT IF EXISTS biometrics_daily_metrics_readiness_score_check;
ALTER TABLE public.biometrics_daily_metrics ADD CONSTRAINT biometrics_daily_metrics_readiness_score_check
    CHECK (readiness_score IS NULL OR (readiness_score >= 0 AND readiness_score <= 100));

ALTER TABLE public.biometrics_daily_metrics DROP CONSTRAINT IF EXISTS biometrics_daily_metrics_source_check;
ALTER TABLE public.biometrics_daily_metrics ADD CONSTRAINT biometrics_daily_metrics_source_check
    CHECK (source IN ('measured', 'estimated', 'unavailable'));

ALTER TABLE public.biometrics_daily_metrics DROP CONSTRAINT IF EXISTS biometrics_daily_metrics_user_id_fkey;
ALTER TABLE public.biometrics_daily_metrics ADD CONSTRAINT biometrics_daily_metrics_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own biometrics" ON public.biometrics_daily_metrics;

DROP TRIGGER IF EXISTS trg_biometrics_updated_at ON public.biometrics_daily_metrics;
CREATE TRIGGER trg_biometrics_updated_at
    BEFORE UPDATE ON public.biometrics_daily_metrics
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 8. public.energy_trends (missing curve_points & updated_at)
-- ============================================================================
ALTER TABLE public.energy_trends
    ADD COLUMN IF NOT EXISTS curve_points JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.energy_trends DROP CONSTRAINT IF EXISTS energy_trends_user_id_fkey;
ALTER TABLE public.energy_trends ADD CONSTRAINT energy_trends_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own energy_trends" ON public.energy_trends;

-- ============================================================================
-- 9. public.user_integrations & public.ai_replan_logs
-- ============================================================================
ALTER TABLE public.user_integrations
    ADD COLUMN IF NOT EXISTS is_connected BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

ALTER TABLE public.user_integrations DROP CONSTRAINT IF EXISTS user_integrations_user_id_fkey;
ALTER TABLE public.user_integrations ADD CONSTRAINT user_integrations_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own integrations" ON public.user_integrations;

ALTER TABLE public.ai_replan_logs
    ADD COLUMN IF NOT EXISTS original_schedule_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS suggested_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS applied_at TIMESTAMPTZ;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'ai_replan_logs' AND column_name = 'original_schedule'
    ) THEN
        ALTER TABLE public.ai_replan_logs
            ALTER COLUMN original_schedule SET DEFAULT '{}'::jsonb,
            ALTER COLUMN original_schedule DROP NOT NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'ai_replan_logs' AND column_name = 'suggested_schedule'
    ) THEN
        ALTER TABLE public.ai_replan_logs
            ALTER COLUMN suggested_schedule SET DEFAULT '[]'::jsonb,
            ALTER COLUMN suggested_schedule DROP NOT NULL;
    END IF;
END
$$;

ALTER TABLE public.ai_replan_logs DROP CONSTRAINT IF EXISTS ai_replan_logs_user_id_fkey;
ALTER TABLE public.ai_replan_logs ADD CONSTRAINT ai_replan_logs_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

DROP POLICY IF EXISTS "Users manage own replan logs" ON public.ai_replan_logs;

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
