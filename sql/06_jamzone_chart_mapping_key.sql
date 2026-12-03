-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/06_jamzone_chart_mapping_key.sql
-- Version: 4.1.5
-- Role: Idempotent v4.1.5 migration adding `jamzone_chart_mapping_key` to all
--   5 song & queue tables (`toogin_jams`, `toogin_active_karaoke`,
--   `toogin_voting_pool`, `toogin_tuesday_queue`, `toogin_karaoke_queue`)
--   and upgrading `sync_song_metadata_to_all_tables` + `trg_propagate_jams_update`
--   without writing nonexistent `song_name` or `artist` columns on normalized
--   `toogin_karaoke_queue`.
-- Interactions:
--   - Run AFTER `sql/01` through `sql/05` in Supabase SQL Editor.
--   - Safe to re-run repeatedly (`IF NOT EXISTS` + `CREATE OR REPLACE`).
--   - Automatically propagates inline edits from `karaoke/tuning.html`,
--     `karaoke/admin.html`, and `karaoke/crew.html` across all 5 tables.
-- Dependencies: PostgreSQL 15+ / Supabase, `public.is_toogin_band_or_admin()`.
-- Layout: sql/06_jamzone_chart_mapping_key.sql
-- ============================================================================

-- 1. Add `jamzone_chart_mapping_key` to EVERY song & queue table (idempotent)
ALTER TABLE public.toogin_jams
  ADD COLUMN IF NOT EXISTS jamzone_chart_mapping_key TEXT NOT NULL DEFAULT '';

ALTER TABLE public.toogin_active_karaoke
  ADD COLUMN IF NOT EXISTS jamzone_chart_mapping_key TEXT NOT NULL DEFAULT '';

ALTER TABLE public.toogin_voting_pool
  ADD COLUMN IF NOT EXISTS jamzone_chart_mapping_key TEXT NOT NULL DEFAULT '';

ALTER TABLE public.toogin_tuesday_queue
  ADD COLUMN IF NOT EXISTS jamzone_chart_mapping_key TEXT NOT NULL DEFAULT '';

ALTER TABLE public.toogin_karaoke_queue
  ADD COLUMN IF NOT EXISTS jamzone_chart_mapping_key TEXT NOT NULL DEFAULT '';

-- Partial index for fast filtering on mapped Jamzone keys
CREATE INDEX IF NOT EXISTS idx_toogin_jams_jamzone_chart_mapping_key
  ON public.toogin_jams (jamzone_chart_mapping_key)
  WHERE jamzone_chart_mapping_key <> '';

-- 2. Upgrade `sync_song_metadata_to_all_tables` RPC to copy
--    `jamzone_chart_mapping_key` into all 4 downstream tables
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

-- 3. Refresh automatic propagation trigger on `public.toogin_jams` UPDATE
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

-- 4. One-pass sync so all downstream tables reflect current `toogin_jams` values
DO $$
BEGIN
  PERFORM public.sync_song_metadata_to_all_tables(NULL);
END $$;
