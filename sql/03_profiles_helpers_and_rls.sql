-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/03_profiles_helpers_and_rls.sql
-- Version: 4.1.0
-- Role: Step 3 of 5 — Adds `toogin_profiles.ui_preferences`, installs
--       SECURITY DEFINER role helpers (`is_toogin_admin`, `is_toogin_band_or_admin`),
--       hardens `trg_protect_profile_roles` (INSERT + UPDATE privilege-escalation
--       guard), and applies browser-safe RLS policies across all 7 tables.
-- Interactions:
--   - Run THIRD (after `02_tuesday_queue_and_lyrics.sql`).
--   - Eliminates any need for `service_role` keys in client browsers.
--   - Open SELECT on queue/lyrics tables enables unauthenticated OBS HUD overlays.
-- Dependencies: PostgreSQL 15+ / Supabase Auth (`auth.uid()`, `auth.role()`).
-- Layout: sql/03_profiles_helpers_and_rls.sql
-- ============================================================================

-- 1. Profile UI preferences & SECURITY DEFINER role helpers
ALTER TABLE public.toogin_profiles
    ADD COLUMN IF NOT EXISTS ui_preferences JSONB NOT NULL DEFAULT '{}'::JSONB;

CREATE OR REPLACE FUNCTION public.is_toogin_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.toogin_profiles
        WHERE id = auth.uid() AND is_admin = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.is_toogin_band_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.toogin_profiles
        WHERE id = auth.uid() AND (is_band_member = TRUE OR is_admin = TRUE)
    );
$$;

REVOKE ALL ON FUNCTION public.is_toogin_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_toogin_band_or_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_toogin_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_toogin_band_or_admin() TO authenticated, service_role;

-- 2. Hardened Privilege-Escalation Guard on `public.toogin_profiles`
--    Covers INSERT & UPDATE and closes any `auth.uid() IS NULL` bypass.
CREATE OR REPLACE FUNCTION public.fn_protect_profile_roles()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_privileged BOOLEAN := (
        current_user IN ('postgres', 'supabase_admin')
        OR COALESCE(auth.role(), '') = 'service_role'
        OR public.is_toogin_admin()
    );
BEGIN
    IF NOT v_privileged THEN
        IF TG_OP = 'INSERT' THEN
            NEW.is_admin := FALSE;
            NEW.is_band_member := FALSE;
        ELSIF TG_OP = 'UPDATE' THEN
            NEW.is_admin := OLD.is_admin;
            NEW.is_band_member := OLD.is_band_member;
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_roles ON public.toogin_profiles;
CREATE TRIGGER trg_protect_profile_roles
    BEFORE INSERT OR UPDATE ON public.toogin_profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_protect_profile_roles();

-- 3. Enable Row Level Security across all 7 tables
ALTER TABLE public.toogin_jams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toogin_voting_pool ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toogin_veto_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toogin_active_karaoke ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toogin_tuesday_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toogin_lyrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.toogin_profiles ENABLE ROW LEVEL SECURITY;

-- Table 1: public.toogin_jams (Public read; Band+Admin insert/update; Admin delete)
DROP POLICY IF EXISTS "Public read toogin_jams" ON public.toogin_jams;
DROP POLICY IF EXISTS "Band or Admin can insert toogin_jams" ON public.toogin_jams;
DROP POLICY IF EXISTS "Band or Admin can update toogin_jams" ON public.toogin_jams;
DROP POLICY IF EXISTS "Band AND Admin can update toogin_jams" ON public.toogin_jams;
DROP POLICY IF EXISTS "Admin can insert toogin_jams" ON public.toogin_jams;
DROP POLICY IF EXISTS "Admin can update toogin_jams" ON public.toogin_jams;
DROP POLICY IF EXISTS "Admin can delete toogin_jams" ON public.toogin_jams;

CREATE POLICY "Public read toogin_jams"
    ON public.toogin_jams FOR SELECT TO anon, authenticated
    USING (TRUE);
CREATE POLICY "Band or Admin can insert toogin_jams"
    ON public.toogin_jams FOR INSERT TO authenticated
    WITH CHECK (public.is_toogin_band_or_admin());
CREATE POLICY "Band or Admin can update toogin_jams"
    ON public.toogin_jams FOR UPDATE TO authenticated
    USING (public.is_toogin_band_or_admin())
    WITH CHECK (public.is_toogin_band_or_admin());
CREATE POLICY "Admin can delete toogin_jams"
    ON public.toogin_jams FOR DELETE TO authenticated
    USING (public.is_toogin_admin());

-- Table 2: public.toogin_voting_pool (Public read; Admin full write)
DROP POLICY IF EXISTS "Public read voting_pool" ON public.toogin_voting_pool;
DROP POLICY IF EXISTS "Admin full access voting_pool" ON public.toogin_voting_pool;

CREATE POLICY "Public read voting_pool"
    ON public.toogin_voting_pool FOR SELECT TO anon, authenticated
    USING (TRUE);
CREATE POLICY "Admin full access voting_pool"
    ON public.toogin_voting_pool FOR ALL TO authenticated
    USING (public.is_toogin_admin())
    WITH CHECK (public.is_toogin_admin());

-- Table 3: public.toogin_veto_votes (Public read; Band+Admin vote write)
DROP POLICY IF EXISTS "Public read veto_votes" ON public.toogin_veto_votes;
DROP POLICY IF EXISTS "Band or Admin write veto_votes" ON public.toogin_veto_votes;
DROP POLICY IF EXISTS "Admin full access veto_votes" ON public.toogin_veto_votes;

CREATE POLICY "Public read veto_votes"
    ON public.toogin_veto_votes FOR SELECT TO anon, authenticated
    USING (TRUE);
CREATE POLICY "Band or Admin write veto_votes"
    ON public.toogin_veto_votes FOR ALL TO authenticated
    USING (public.is_toogin_band_or_admin())
    WITH CHECK (public.is_toogin_band_or_admin());

-- Table 4: public.toogin_active_karaoke (Public read for HUD/queue; Admin full write)
DROP POLICY IF EXISTS "Public read active_karaoke" ON public.toogin_active_karaoke;
DROP POLICY IF EXISTS "Admin full access active_karaoke" ON public.toogin_active_karaoke;

CREATE POLICY "Public read active_karaoke"
    ON public.toogin_active_karaoke FOR SELECT TO anon, authenticated
    USING (TRUE);
CREATE POLICY "Admin full access active_karaoke"
    ON public.toogin_active_karaoke FOR ALL TO authenticated
    USING (public.is_toogin_admin())
    WITH CHECK (public.is_toogin_admin());

-- Table 5: public.toogin_tuesday_queue (Public read for OBS HUD; Band+Admin write)
DROP POLICY IF EXISTS "Public read toogin_tuesday_queue" ON public.toogin_tuesday_queue;
DROP POLICY IF EXISTS "Band or Admin write toogin_tuesday_queue" ON public.toogin_tuesday_queue;
DROP POLICY IF EXISTS "Public read tuesday_queue" ON public.toogin_tuesday_queue;
DROP POLICY IF EXISTS "Band or Admin write tuesday_queue" ON public.toogin_tuesday_queue;

CREATE POLICY "Public read tuesday_queue"
    ON public.toogin_tuesday_queue FOR SELECT TO anon, authenticated
    USING (TRUE);
CREATE POLICY "Band or Admin write tuesday_queue"
    ON public.toogin_tuesday_queue FOR ALL TO authenticated
    USING (public.is_toogin_band_or_admin())
    WITH CHECK (public.is_toogin_band_or_admin());

-- Table 6: public.toogin_lyrics (Public read for OBS HUD; Band+Admin write)
DROP POLICY IF EXISTS "Public read toogin_lyrics" ON public.toogin_lyrics;
DROP POLICY IF EXISTS "Band or Admin write toogin_lyrics" ON public.toogin_lyrics;

CREATE POLICY "Public read toogin_lyrics"
    ON public.toogin_lyrics FOR SELECT TO anon, authenticated
    USING (TRUE);
CREATE POLICY "Band or Admin write toogin_lyrics"
    ON public.toogin_lyrics FOR ALL TO authenticated
    USING (public.is_toogin_band_or_admin())
    WITH CHECK (public.is_toogin_band_or_admin());

-- Table 7: public.toogin_profiles (Self/Band/Admin read; Self pref update + Admin full update)
DROP POLICY IF EXISTS "Users can read own profile" ON public.toogin_profiles;
DROP POLICY IF EXISTS "Band or Admin can read all profiles" ON public.toogin_profiles;
DROP POLICY IF EXISTS "Users can update own profile preferences" ON public.toogin_profiles;
DROP POLICY IF EXISTS "Admin can update any profile" ON public.toogin_profiles;

CREATE POLICY "Users can read own profile"
    ON public.toogin_profiles FOR SELECT TO authenticated
    USING (id = auth.uid());
CREATE POLICY "Band or Admin can read all profiles"
    ON public.toogin_profiles FOR SELECT TO authenticated
    USING (public.is_toogin_band_or_admin());
CREATE POLICY "Users can update own profile preferences"
    ON public.toogin_profiles FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());
CREATE POLICY "Admin can update any profile"
    ON public.toogin_profiles FOR UPDATE TO authenticated
    USING (public.is_toogin_admin())
    WITH CHECK (public.is_toogin_admin());
