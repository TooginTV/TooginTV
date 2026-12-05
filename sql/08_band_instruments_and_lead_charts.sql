-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/08_band_instruments_and_lead_charts.sql
-- Version: 4.2.0
-- Role: Idempotent v4.2.0 migration creating:
--       1. public.toogin_band_instruments (musician instrument profiles & tuning
--          swap cues with primary/secondary tunings and notes).
--       2. public.toogin_stage_layouts (per-user, per-instrument_type 12x12 CSS
--          Grid Stage HUD layouts persisted in Supabase for cross-device sync).
--       3. Optional lead_guitar_chart_* columns across toogin_jams,
--          toogin_active_karaoke, and toogin_tuesday_queue plus upgraded
--          sync_song_metadata_to_all_tables RPC.
-- Interactions:
--   - Run AFTER sql/07_active_karaoke_spotify_uri.sql in Supabase SQL Editor.
--   - Consumed by karaoke/instruments.html, js/toogin-music.js,
--     js/components/chart-viewer.js, and karaoke/obs-stage-4n8v2x6k.html.
--   - Safe to re-run repeatedly (IF NOT EXISTS + CREATE OR REPLACE).
-- Dependencies: PostgreSQL 15+ / Supabase, public.toogin_profiles,
--               public.is_toogin_admin(), public.is_toogin_band_or_admin().
-- Layout: sql/08_band_instruments_and_lead_charts.sql
-- ============================================================================

-- Shared updated_at touch trigger function
CREATE OR REPLACE FUNCTION public.fn_touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. public.toogin_band_instruments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.toogin_band_instruments (
  instrument_id TEXT PRIMARY KEY,
  instrument_type TEXT NOT NULL
    CHECK (instrument_type IN (
      'Guitar',
      'Lead Guitar',
      'Rhythm Guitar',
      'Bass',
      'Drums',
      'Keyboard',
      'Other'
    )),
  uid UUID NOT NULL REFERENCES public.toogin_profiles(id) ON DELETE CASCADE,
  instrument_description TEXT NOT NULL,
  primary_tuning TEXT NOT NULL DEFAULT 'E Standard',
  primary_tuning_note TEXT NOT NULL DEFAULT '',
  secondary_tuning TEXT NOT NULL DEFAULT '',
  secondary_tuning_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_toogin_band_instruments_uid
  ON public.toogin_band_instruments (uid);

CREATE INDEX IF NOT EXISTS idx_toogin_band_instruments_type
  ON public.toogin_band_instruments (instrument_type);

DROP TRIGGER IF EXISTS trg_touch_band_instrument_updated_at ON public.toogin_band_instruments;
CREATE TRIGGER trg_touch_band_instrument_updated_at
  BEFORE UPDATE ON public.toogin_band_instruments
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_touch_updated_at();

ALTER TABLE public.toogin_band_instruments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.toogin_band_instruments FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.toogin_band_instruments TO authenticated;

DROP POLICY IF EXISTS "Band or Admin can read toogin_band_instruments" ON public.toogin_band_instruments;
CREATE POLICY "Band or Admin can read toogin_band_instruments"
  ON public.toogin_band_instruments
  FOR SELECT
  TO authenticated
  USING (public.is_toogin_band_or_admin());

DROP POLICY IF EXISTS "Band can insert own instruments or Admin any" ON public.toogin_band_instruments;
CREATE POLICY "Band can insert own instruments or Admin any"
  ON public.toogin_band_instruments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_toogin_admin()
    OR (public.is_toogin_band_or_admin() AND uid = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Band can update own instruments or Admin any" ON public.toogin_band_instruments;
CREATE POLICY "Band can update own instruments or Admin any"
  ON public.toogin_band_instruments
  FOR UPDATE
  TO authenticated
  USING (
    public.is_toogin_admin()
    OR (public.is_toogin_band_or_admin() AND uid = (SELECT auth.uid()))
  )
  WITH CHECK (
    public.is_toogin_admin()
    OR (public.is_toogin_band_or_admin() AND uid = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Band can delete own instruments or Admin any" ON public.toogin_band_instruments;
CREATE POLICY "Band can delete own instruments or Admin any"
  ON public.toogin_band_instruments
  FOR DELETE
  TO authenticated
  USING (
    public.is_toogin_admin()
    OR (public.is_toogin_band_or_admin() AND uid = (SELECT auth.uid()))
  );

-- ----------------------------------------------------------------------------
-- 2. public.toogin_stage_layouts (Per-User, Per-Instrument 12x12 Stage Layouts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.toogin_stage_layouts (
  uid UUID NOT NULL REFERENCES public.toogin_profiles(id) ON DELETE CASCADE,
  instrument_type TEXT NOT NULL
    CHECK (instrument_type IN (
      'Lead Guitar',
      'Rhythm Guitar',
      'Bass',
      'Drums',
      'Keyboard',
      'Other'
    )),
  layout_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (uid, instrument_type)
);

CREATE INDEX IF NOT EXISTS idx_toogin_stage_layouts_uid
  ON public.toogin_stage_layouts (uid);

DROP TRIGGER IF EXISTS trg_touch_stage_layout_updated_at ON public.toogin_stage_layouts;
CREATE TRIGGER trg_touch_stage_layout_updated_at
  BEFORE UPDATE ON public.toogin_stage_layouts
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_touch_updated_at();

ALTER TABLE public.toogin_stage_layouts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.toogin_stage_layouts FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.toogin_stage_layouts TO authenticated;

DROP POLICY IF EXISTS "Users read own stage layouts or Admin any" ON public.toogin_stage_layouts;
CREATE POLICY "Users read own stage layouts or Admin any"
  ON public.toogin_stage_layouts
  FOR SELECT
  TO authenticated
  USING (
    uid = (SELECT auth.uid())
    OR public.is_toogin_admin()
  );

DROP POLICY IF EXISTS "Users insert own stage layouts or Admin any" ON public.toogin_stage_layouts;
CREATE POLICY "Users insert own stage layouts or Admin any"
  ON public.toogin_stage_layouts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uid = (SELECT auth.uid())
    OR public.is_toogin_admin()
  );

DROP POLICY IF EXISTS "Users update own stage layouts or Admin any" ON public.toogin_stage_layouts;
CREATE POLICY "Users update own stage layouts or Admin any"
  ON public.toogin_stage_layouts
  FOR UPDATE
  TO authenticated
  USING (
    uid = (SELECT auth.uid())
    OR public.is_toogin_admin()
  )
  WITH CHECK (
    uid = (SELECT auth.uid())
    OR public.is_toogin_admin()
  );

DROP POLICY IF EXISTS "Users delete own stage layouts or Admin any" ON public.toogin_stage_layouts;
CREATE POLICY "Users delete own stage layouts or Admin any"
  ON public.toogin_stage_layouts
  FOR DELETE
  TO authenticated
  USING (
    uid = (SELECT auth.uid())
    OR public.is_toogin_admin()
  );

-- ----------------------------------------------------------------------------
-- 3. Optional lead_guitar_chart_* columns for dedicated Lead Guitar charts
-- ----------------------------------------------------------------------------
ALTER TABLE public.toogin_jams
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_rotation SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE public.toogin_active_karaoke
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_rotation SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE public.toogin_tuesday_queue
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lead_guitar_chart_rotation SMALLINT NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_jams_lead_guitar_rot') THEN
    ALTER TABLE public.toogin_jams
      ADD CONSTRAINT chk_toogin_jams_lead_guitar_rot CHECK (lead_guitar_chart_rotation IN (0, 90, 180, 270));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_active_lead_guitar_rot') THEN
    ALTER TABLE public.toogin_active_karaoke
      ADD CONSTRAINT chk_toogin_active_lead_guitar_rot CHECK (lead_guitar_chart_rotation IN (0, 90, 180, 270));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tuesday_lead_guitar_rot') THEN
    ALTER TABLE public.toogin_tuesday_queue
      ADD CONSTRAINT chk_tuesday_lead_guitar_rot CHECK (lead_guitar_chart_rotation IN (0, 90, 180, 270));
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Upgrade sync_song_metadata_to_all_tables RPC to propagate lead_guitar_chart_*
-- ----------------------------------------------------------------------------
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
    lead_guitar_chart_text = COALESCE(j.lead_guitar_chart_text, ''),
    guitar_chart_url = j.guitar_chart_url,
    bass_chart_url = j.bass_chart_url,
    lead_guitar_chart_url = COALESCE(j.lead_guitar_chart_url, ''),
    guitar_chart_rotation = j.guitar_chart_rotation,
    bass_chart_rotation = j.bass_chart_rotation,
    lead_guitar_chart_rotation = COALESCE(j.lead_guitar_chart_rotation, 0)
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
    lead_guitar_chart_text = COALESCE(j.lead_guitar_chart_text, ''),
    guitar_chart_url = j.guitar_chart_url,
    bass_chart_url = j.bass_chart_url,
    lead_guitar_chart_url = COALESCE(j.lead_guitar_chart_url, ''),
    guitar_chart_rotation = j.guitar_chart_rotation,
    bass_chart_rotation = j.bass_chart_rotation,
    lead_guitar_chart_rotation = COALESCE(j.lead_guitar_chart_rotation, 0)
  FROM public.toogin_jams j
  WHERE t.song_id = j.id
    AND t.status IN ('queued', 'prepping', 'on_stage')
    AND (p_song_id IS NULL OR j.id = p_song_id);
  GET DIAGNOSTICS v_tuesday_updated = ROW_COUNT;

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

-- ----------------------------------------------------------------------------
-- 5. Enroll new tables in Supabase Realtime publication (idempotent)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  rt_tbl TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH rt_tbl IN ARRAY ARRAY['toogin_band_instruments', 'toogin_stage_layouts'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = rt_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', rt_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;
