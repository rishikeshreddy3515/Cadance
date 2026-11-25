-- Migration: Lock execute privileges on check_and_increment_ai_rate_limit RPC
-- Security fix: Prevent authenticated/anonymous clients from calling SECURITY DEFINER
-- rate limit function for arbitrary p_user_id values.

REVOKE ALL ON FUNCTION public.check_and_increment_ai_rate_limit(UUID, INTEGER) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.check_and_increment_ai_rate_limit(UUID, INTEGER) FROM anon;
REVOKE EXECUTE ON FUNCTION public.check_and_increment_ai_rate_limit(UUID, INTEGER) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_ai_rate_limit(UUID, INTEGER) TO service_role;

-- Harden search_path and lock down table write permissions for client roles
ALTER FUNCTION public.check_and_increment_ai_rate_limit(UUID, INTEGER)
    SET search_path = pg_catalog, public;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.ai_rate_limits FROM anon, authenticated;
REVOKE SELECT ON TABLE public.ai_rate_limits FROM anon;
GRANT SELECT ON TABLE public.ai_rate_limits TO authenticated;
