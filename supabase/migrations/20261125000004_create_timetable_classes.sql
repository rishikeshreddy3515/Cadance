-- Phase 5: Recurring Timetable Classes imported from images, PDFs, or spreadsheets

CREATE TABLE IF NOT EXISTS public.timetable_classes (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    series_id TEXT NOT NULL,
    title TEXT NOT NULL,
    day_of_week SMALLINT NOT NULL CHECK (day_of_week >= 0 AND day_of_week <= 6),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    location TEXT,
    instructor TEXT,
    semester_start DATE NOT NULL,
    semester_end DATE NOT NULL,
    time_zone TEXT NOT NULL DEFAULT 'UTC',
    skipped_dates TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    exceptions JSONB NOT NULL DEFAULT '{}'::jsonb,
    color TEXT DEFAULT '#6366F1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timetable_classes_user_semester
    ON public.timetable_classes(user_id, semester_start, semester_end);

ALTER TABLE public.timetable_classes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "TimetableClasses: users manage own" ON public.timetable_classes;
CREATE POLICY "TimetableClasses: users manage own"
    ON public.timetable_classes FOR ALL TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP TRIGGER IF EXISTS trg_timetable_classes_updated_at ON public.timetable_classes;
CREATE TRIGGER trg_timetable_classes_updated_at
    BEFORE UPDATE ON public.timetable_classes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
