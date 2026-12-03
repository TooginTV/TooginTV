-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/05_verify_cam_profile.sql
-- Version: 4.1.0
-- Role: Step 5 of 5 — Strictly read-only post-migration verification checking
--       Cam's (`cameronnathanboone@gmail.com`) Band/Admin role flags and
--       confirming all 7 RLS-enabled tables and Realtime publications exist.
-- Interactions:
--   - Run LAST (after `04_metadata_sync_and_realtime.sql`) in Supabase SQL Editor.
--   - Performs ZERO writes; safe to re-run at any time as a health check.
-- Dependencies: `public.toogin_profiles` and `pg_tables` / `pg_publication_tables`.
-- Layout: sql/05_verify_cam_profile.sql
-- ============================================================================

-- 1. Read-only Cam Band/Admin status check (zero writes)
WITH target AS (
    SELECT 'cameronnathanboone@gmail.com'::TEXT AS expected_email
),
cam AS (
    SELECT
        p.id,
        p.email,
        p.performer_name,
        COALESCE(p.is_band_member, FALSE) AS is_band_member,
        COALESCE(p.is_admin, FALSE) AS is_admin
    FROM public.toogin_profiles p
    WHERE LOWER(TRIM(p.email)) = 'cameronnathanboone@gmail.com'
    LIMIT 1
)
SELECT
    COALESCE(cam.email, target.expected_email) AS email,
    cam.performer_name,
    cam.is_band_member,
    cam.is_admin,
    CASE
        WHEN cam.id IS NULL THEN 'WARNING: No profile found for cameronnathanboone@gmail.com.'
        WHEN cam.is_band_member AND cam.is_admin THEN 'OK: Cam has BOTH is_band_member and is_admin.'
        WHEN cam.is_band_member THEN 'REMINDER: Cam needs is_admin = TRUE for admin.html.'
        WHEN cam.is_admin THEN 'REMINDER: Cam needs is_band_member = TRUE for tuning.html.'
        ELSE 'REMINDER: Cam needs BOTH is_band_member and is_admin enabled.'
    END AS status_reminder
FROM target
LEFT JOIN cam ON TRUE;

-- 2. Read-only RLS & Realtime table health check
SELECT
    t.tablename,
    t.rowsecurity AS rls_enabled,
    EXISTS (
        SELECT 1
        FROM pg_publication_tables pt
        WHERE pt.pubname = 'supabase_realtime'
          AND pt.schemaname = 'public'
          AND pt.tablename = t.tablename
    ) AS in_realtime_pub
FROM pg_tables t
WHERE t.schemaname = 'public'
  AND t.tablename IN (
      'toogin_jams',
      'toogin_voting_pool',
      'toogin_veto_votes',
      'toogin_active_karaoke',
      'toogin_karaoke_queue',
      'toogin_tuesday_queue',
      'toogin_lyrics',
      'toogin_profiles'
  )
ORDER BY t.tablename;
