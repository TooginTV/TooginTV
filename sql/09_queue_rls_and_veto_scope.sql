-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/09_queue_rls_and_veto_scope.sql
-- Version: 4.3.1
-- Role:
--   Security & RLS hardening migration for:
--     1. public.toogin_karaoke_queue: Enables Row Level Security with public
--        read, validated guest/audience queue insert (status='queued'), and
--        Band/Admin management (plus self-cancel of own queued request).
--     2. public.toogin_veto_votes: Replaces broad FOR ALL band policy with
--        user-scoped INSERT/UPDATE/DELETE so band members cannot modify or
--        delete another member's veto votes, while Admins retain full reset.
-- Interactions:
--   - Relies on public.is_toogin_admin() and public.is_toogin_band_or_admin()
--     defined in sql/03_profiles_helpers_and_rls.sql.
--   - Compatible with js/components/signup-modal.js and karaoke/voting.html.
--   - Idempotent: safe to re-run in the Supabase SQL Editor.
-- Layout: sql/09_queue_rls_and_veto_scope.sql
-- ============================================================================

-- 1. public.toogin_karaoke_queue RLS
ALTER TABLE public.toogin_karaoke_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read karaoke_queue" ON public.toogin_karaoke_queue;
DROP POLICY IF EXISTS "Public insert queued karaoke requests" ON public.toogin_karaoke_queue;
DROP POLICY IF EXISTS "Band or Admin update karaoke_queue" ON public.toogin_karaoke_queue;
DROP POLICY IF EXISTS "Band Admin or owner delete karaoke_queue" ON public.toogin_karaoke_queue;

CREATE POLICY "Public read karaoke_queue"
    ON public.toogin_karaoke_queue FOR SELECT TO anon, authenticated
    USING (TRUE);

CREATE POLICY "Public insert queued karaoke requests"
    ON public.toogin_karaoke_queue FOR INSERT TO anon, authenticated
    WITH CHECK (
        status = 'queued'
        AND length(trim(coalesce(performer_name, ''))) > 0
        AND (
            user_id IS NULL
            OR user_id = auth.uid()
            OR public.is_toogin_band_or_admin()
        )
    );

CREATE POLICY "Band or Admin update karaoke_queue"
    ON public.toogin_karaoke_queue FOR UPDATE TO authenticated
    USING (public.is_toogin_band_or_admin())
    WITH CHECK (public.is_toogin_band_or_admin());

CREATE POLICY "Band Admin or owner delete karaoke_queue"
    ON public.toogin_karaoke_queue FOR DELETE TO authenticated
    USING (
        public.is_toogin_band_or_admin()
        OR (user_id IS NOT NULL AND user_id = auth.uid() AND status = 'queued')
    );

-- 2. public.toogin_veto_votes scoped policies
ALTER TABLE public.toogin_veto_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Band or Admin write veto_votes" ON public.toogin_veto_votes;
DROP POLICY IF EXISTS "Band or Admin insert own veto_votes" ON public.toogin_veto_votes;
DROP POLICY IF EXISTS "Band or Admin update own veto_votes" ON public.toogin_veto_votes;
DROP POLICY IF EXISTS "Band or Admin delete own veto_votes" ON public.toogin_veto_votes;

CREATE POLICY "Band or Admin insert own veto_votes"
    ON public.toogin_veto_votes FOR INSERT TO authenticated
    WITH CHECK (
        public.is_toogin_admin()
        OR (public.is_toogin_band_or_admin() AND user_id = auth.uid())
    );

CREATE POLICY "Band or Admin update own veto_votes"
    ON public.toogin_veto_votes FOR UPDATE TO authenticated
    USING (
        public.is_toogin_admin()
        OR (public.is_toogin_band_or_admin() AND user_id = auth.uid())
    )
    WITH CHECK (
        public.is_toogin_admin()
        OR (public.is_toogin_band_or_admin() AND user_id = auth.uid())
    );

CREATE POLICY "Band or Admin delete own veto_votes"
    ON public.toogin_veto_votes FOR DELETE TO authenticated
    USING (
        public.is_toogin_admin()
        OR (public.is_toogin_band_or_admin() AND user_id = auth.uid())
    );
