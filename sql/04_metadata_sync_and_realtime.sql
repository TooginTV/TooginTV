-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/04_metadata_sync_and_realtime.sql
-- Version: 4.1.0
-- Role: Step 4 of 5 — Installs hardened `sync_song_metadata_to_all_tables` RPC
--       (blocking anonymous callers while supporting SQL Editor/service_role
--       and Band/Admin), `trg_propagate_jams_update` trigger, and idempotent
--       `supabase_realtime` publication enrollment for all live show tables.
-- Interactions:
--   - Run FOURTH (after `03_profiles_helpers_and_rls.sql`).
--   - Invoked automatically on `toogin_jams` UPDATE and manually via the
--     "Push Metadata to All Tables" button in `karaoke/admin.html`.
-- Dependencies: `is_toogin_band_or_admin()` from `03_profiles_helpers_and_rls.sql`.
-- Layout: sql/04_metadata_sync_and_realtime.sql
-- ============================================================================

-- 1. Metadata propagation RPC (anonymous execution explicitly revoked)
CREATE OR REPLACE FUNCTION public.sync_song_metadata_to_all_tables(p_song_id BIGINT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_privileged BOOLEAN := (
        current_user IN ('postgres', 'supabase_admin')
        OR COALESCE(auth.role(), '') = 'service_role'
        OR public.is_toogin_band_or_admin()
    );
    v_voting_updated INT := 0;
    v_active_updated INT := 0;
    v_tuesday_updated INT := 0;
BEGIN
    IF NOT v_privileged THEN
        RAISE EXCEPTION 'Permission denied: Band Member, Admin, or service_role required.';
    END IF;

    UPDATE public.toogin_voting_pool p
    SET
        song_name = j.song_name,
        artist = j.artist,
        original_key = j.original_key,
        toogin_preferred_key = j.toogin_preferred_key,
        tuning_offset = j.tuning_offset,
        bpm = j.bpm,
        is_ryans_version = j.is_ryans_version,
        jamzone_has_lyrics = j.jamzone_has_lyrics
    FROM public.toogin_jams j
    WHERE p.song_id = j.id
      AND (p_song_id IS NULL OR j.id = p_song_id);
    GET DIAGNOSTICS v_voting_updated = ROW_COUNT;

    UPDATE public.toogin_active_karaoke a
    SET
        song_name = j.song_name,
        artist = j.artist,
        original_key = j.original_key,
        toogin_preferred_key = j.toogin_preferred_key,
        tuning_offset = j.tuning_offset,
        bpm = j.bpm,
        is_ryans_version = j.is_ryans_version,
        jamzone_has_lyrics = j.jamzone_has_lyrics,
        guitar_chart_text = j.guitar_chart_text,
        bass_chart_text = j.bass_chart_text,
        guitar_chart_url = j.guitar_chart_url,
        bass_chart_url = j.bass_chart_url,
        guitar_chart_rotation = j.guitar_chart_rotation,
        bass_chart_rotation = j.bass_chart_rotation
    FROM public.toogin_jams j
    WHERE a.song_id = j.id
      AND (p_song_id IS NULL OR j.id = p_song_id);
    GET DIAGNOSTICS v_active_updated = ROW_COUNT;

    UPDATE public.toogin_tuesday_queue t
    SET
        song_name = j.song_name,
        artist = j.artist,
        original_key = j.original_key,
        toogin_preferred_key = j.toogin_preferred_key,
        tuning_offset = j.tuning_offset,
        bpm = j.bpm,
        guitar_chart_text = j.guitar_chart_text,
        bass_chart_text = j.bass_chart_text,
        guitar_chart_url = j.guitar_chart_url,
        bass_chart_url = j.bass_chart_url,
        guitar_chart_rotation = j.guitar_chart_rotation,
        bass_chart_rotation = j.bass_chart_rotation
    FROM public.toogin_jams j
    WHERE t.song_id = j.id
      AND t.status IN ('queued', 'prepping', 'on_stage')
      AND (p_song_id IS NULL OR j.id = p_song_id);
    GET DIAGNOSTICS v_tuesday_updated = ROW_COUNT;

    RETURN jsonb_build_object(
        'voting_pool_updated', v_voting_updated,
        'active_karaoke_updated', v_active_updated,
        'tuesday_queue_updated', v_tuesday_updated
    );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_song_metadata_to_all_tables(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_song_metadata_to_all_tables(BIGINT) TO authenticated, service_role;

-- 2. Automatic propagation trigger on `public.toogin_jams` UPDATE
CREATE OR REPLACE FUNCTION public.fn_propagate_jams_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    PERFORM public.sync_song_metadata_to_all_tables(NEW.id);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_propagate_jams_update ON public.toogin_jams;
CREATE TRIGGER trg_propagate_jams_update
    AFTER UPDATE ON public.toogin_jams
    FOR EACH ROW
    WHEN (OLD IS DISTINCT FROM NEW)
    EXECUTE FUNCTION public.fn_propagate_jams_update();

-- 3. Supabase Realtime publication enrollment (idempotent, skips absent tables)
DO $$
DECLARE
    rt_tbl TEXT;
BEGIN
    FOREACH rt_tbl IN ARRAY ARRAY[
        'toogin_jams',
        'toogin_voting_pool',
        'toogin_veto_votes',
        'toogin_active_karaoke',
        'toogin_karaoke_queue',
        'toogin_tuesday_queue',
        'toogin_lyrics'
    ] LOOP
        IF to_regclass(format('public.%I', rt_tbl)) IS NOT NULL
           AND NOT EXISTS (
               SELECT 1
               FROM pg_publication_tables
               WHERE pubname = 'supabase_realtime'
                 AND schemaname = 'public'
                 AND tablename = rt_tbl
           )
        THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', rt_tbl);
        END IF;
    END LOOP;
END $$;
