-- Drop unused SECURITY DEFINER view `public.feature_requests_public`.
-- The app reads feature requests server-side via Drizzle/service role; nothing
-- queries this view, so removing it closes the anonymous PostgREST read path
-- and resolves the Supabase Security Definer View advisor alert.

drop view if exists public.feature_requests_public;
