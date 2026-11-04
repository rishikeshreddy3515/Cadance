-- Migration: Create ai_rate_limits table and atomic rate check procedure
-- Purpose: Enforce per-user daily rate limits on AI scheduling Edge Function

CREATE TABLE IF NOT EXISTS public.ai_rate_limits (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    request_count INTEGER NOT NULL DEFAULT 1,
    last_request_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, date)
);

-- Enable Row Level Security
ALTER TABLE public.ai_rate_limits ENABLE ROW LEVEL SECURITY;

-- Allow authenticated users to view their own rate limit usage
CREATE POLICY "Users can view own rate limits"
    ON public.ai_rate_limits
    FOR SELECT
    TO authenticated
    USING (auth.uid() = user_id);

-- Create index for user_id lookup
CREATE INDEX IF NOT EXISTS idx_ai_rate_limits_user_date ON public.ai_rate_limits(user_id, date);

-- Atomic function to check and increment user daily rate limit
CREATE OR REPLACE FUNCTION public.check_and_increment_ai_rate_limit(
    p_user_id UUID,
    p_max_daily INTEGER DEFAULT 50
)
RETURNS TABLE (
    allowed BOOLEAN,
    remaining INTEGER,
    current_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_count INTEGER;
BEGIN
    -- Insert new day record or increment existing counter atomically
    INSERT INTO public.ai_rate_limits (user_id, date, request_count, last_request_at)
    VALUES (p_user_id, CURRENT_DATE, 1, NOW())
    ON CONFLICT (user_id, date)
    DO UPDATE SET
        request_count = public.ai_rate_limits.request_count + 1,
        last_request_at = NOW()
    RETURNING request_count INTO v_count;

    IF v_count > p_max_daily THEN
        RETURN QUERY SELECT false, 0, v_count;
    ELSE
        RETURN QUERY SELECT true, (p_max_daily - v_count), v_count;
    END IF;
END;
$$;

