-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/07_active_karaoke_spotify_uri.sql
-- Version: 4.1.6
-- Role: Idempotent v4.1.6 migration adding `spotify_uri` to
--   `public.toogin_active_karaoke` and upgrading
--   `sync_song_metadata_to_all_tables(bigint)` so direct Spotify track links
--   propagate automatically from `toogin_jams` into `toogin_active_karaoke`
--   for `karaoke/karaoke.html`, while preserving normalized
--   `toogin_karaoke_queue` handling.
-- Interactions:
--   - Run AFTER `sql/06_jamzone_chart_mapping_key.sql` in Supabase SQL Editor.
--   - Safe to re-run repeatedly (`IF NOT EXISTS` + `CREATE OR REPLACE`).
--   - Automatically triggered on `toogin_jams` UPDATE via
--     `trg_propagate_jams_update`.
-- Dependencies: PostgreSQL 15+ / Supabase, `public.is_toogin_band_or_admin()`.
-- Layout: sql/07_active_karaoke_spotify_uri.sql
-- ============================================================================

-- 1. Add `spotify_uri` to `public.toogin_active_karaoke` (idempotent)
ALTER TABLE public.toogin_active_karaoke
  ADD COLUMN IF NOT EXISTS spotify_uri TEXT NOT NULL DEFAULT '';

-- 2. Upgrade `sync_song_metadata_to_all_tables` RPC to also mirror `spotify_uri`
--    into `toogin_active_karaoke` while preserving normalized `toogin_karaoke_queue`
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
  v_karaoke_queue_updated INT := 0;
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
    jamzone_has_lyrics = j.jamzone_has_lyrics,
    jamzone_chart_mapping_key = COALESCE(j.jamzone_chart_mapping_key, '')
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
    jamzone_chart_mapping_key = COALESCE(j.jamzone_chart_mapping_key, ''),
    spotify_uri = COALESCE(j.spotify_uri, ''),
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
    jamzone_chart_mapping_key = COALESCE(j.jamzone_chart_mapping_key, ''),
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

  -- `toogin_karaoke_queue` is normalized (joins `toogin_active_karaoke` via `song_id` FK)
  UPDATE public.toogin_karaoke_queue q
  SET
    jamzone_chart_mapping_key = COALESCE(j.jamzone_chart_mapping_key, '')
  FROM public.toogin_jams j
  WHERE q.song_id = j.id
    AND q.status IN ('queued', 'on_stage')
    AND (p_song_id IS NULL OR j.id = p_song_id);
  GET DIAGNOSTICS v_karaoke_queue_updated = ROW_COUNT;

  RETURN jsonb_build_object(
    'voting_pool_updated', v_voting_updated,
    'active_karaoke_updated', v_active_updated,
    'tuesday_queue_updated', v_tuesday_updated,
    'karaoke_queue_updated', v_karaoke_queue_updated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sync_song_metadata_to_all_tables(BIGINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_song_metadata_to_all_tables(BIGINT) TO authenticated, service_role;

-- 3. One-pass backfill so `toogin_active_karaoke.spotify_uri` populates immediately
DO $$
BEGIN
  PERFORM public.sync_song_metadata_to_all_tables(NULL);
END $$;
