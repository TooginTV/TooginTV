-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/01_catalog_columns_and_constraints.sql
-- Version: 4.1.0
-- Role: Step 1 of 5 — Idempotent catalog & stage table column upgrades
--       (`is_ryans_version`, `bpm NUMERIC(6,2)`, chart rotation), legacy
--       INTEGER-to-NUMERIC BPM migration, rotation/BPM CHECK constraints,
--       one-time `jamzone_has_lyrics` backfill, and partial filter indexes.
-- Interactions:
--   - Run FIRST in Supabase SQL Editor before 02–05.
--   - Alters `public.toogin_jams`, `public.toogin_voting_pool`, and
--     `public.toogin_active_karaoke` for admin, tuning, crew, and HUD pages.
-- Dependencies: PostgreSQL 15+ / Supabase (`public.toogin_jams` base tables).
-- Layout: sql/01_catalog_columns_and_constraints.sql
-- ============================================================================

-- 1. Add v4.1.0 columns across catalog & stage tables (idempotent)
ALTER TABLE public.toogin_jams
    ADD COLUMN IF NOT EXISTS is_ryans_version BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS bpm NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS guitar_chart_rotation SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS bass_chart_rotation SMALLINT NOT NULL DEFAULT 0;

ALTER TABLE public.toogin_voting_pool
    ADD COLUMN IF NOT EXISTS is_ryans_version BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS bpm NUMERIC(6,2);

ALTER TABLE public.toogin_active_karaoke
    ADD COLUMN IF NOT EXISTS is_ryans_version BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS bpm NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS guitar_chart_rotation SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS bass_chart_rotation SMALLINT NOT NULL DEFAULT 0;

-- 2. Upgrade any legacy INTEGER bpm columns to NUMERIC(6,2) idempotently
DO $$
DECLARE
    tbl TEXT;
    col_type TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY['toogin_jams', 'toogin_voting_pool', 'toogin_active_karaoke'] LOOP
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'bpm';

        IF col_type IS NOT NULL AND col_type <> 'numeric' THEN
            EXECUTE format(
                'ALTER TABLE public.%I ALTER COLUMN bpm TYPE NUMERIC(6,2) USING bpm::NUMERIC(6,2)',
                tbl
            );
        END IF;
    END LOOP;
END $$;

-- 3. Chart rotation (0/90/180/270) & BPM (30..300) sanity constraints
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_jams_guitar_rot') THEN
        ALTER TABLE public.toogin_jams
            ADD CONSTRAINT chk_toogin_jams_guitar_rot CHECK (guitar_chart_rotation IN (0, 90, 180, 270));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_jams_bass_rot') THEN
        ALTER TABLE public.toogin_jams
            ADD CONSTRAINT chk_toogin_jams_bass_rot CHECK (bass_chart_rotation IN (0, 90, 180, 270));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_jams_bpm_range') THEN
        ALTER TABLE public.toogin_jams
            ADD CONSTRAINT chk_toogin_jams_bpm_range CHECK (bpm IS NULL OR (bpm >= 30 AND bpm <= 300));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_active_guitar_rot') THEN
        ALTER TABLE public.toogin_active_karaoke
            ADD CONSTRAINT chk_toogin_active_guitar_rot CHECK (guitar_chart_rotation IN (0, 90, 180, 270));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_toogin_active_bass_rot') THEN
        ALTER TABLE public.toogin_active_karaoke
            ADD CONSTRAINT chk_toogin_active_bass_rot CHECK (bass_chart_rotation IN (0, 90, 180, 270));
    END IF;
END $$;

-- 4. Safe one-time backfill for `jamzone_has_lyrics` ONLY when newly added
DO $$
DECLARE
    jams_col_existed BOOLEAN;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'toogin_jams'
          AND column_name = 'jamzone_has_lyrics'
    ) INTO jams_col_existed;

    ALTER TABLE public.toogin_jams ADD COLUMN IF NOT EXISTS jamzone_has_lyrics BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE public.toogin_voting_pool ADD COLUMN IF NOT EXISTS jamzone_has_lyrics BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE public.toogin_active_karaoke ADD COLUMN IF NOT EXISTS jamzone_has_lyrics BOOLEAN NOT NULL DEFAULT FALSE;

    IF NOT jams_col_existed THEN
        UPDATE public.toogin_jams
            SET jamzone_has_lyrics = TRUE
            WHERE is_in_jamzone = TRUE;
        UPDATE public.toogin_voting_pool p
            SET jamzone_has_lyrics = TRUE
            FROM public.toogin_jams j
            WHERE p.song_id = j.id AND j.is_in_jamzone = TRUE;
        UPDATE public.toogin_active_karaoke a
            SET jamzone_has_lyrics = TRUE
            FROM public.toogin_jams j
            WHERE a.song_id = j.id AND j.is_in_jamzone = TRUE;
    END IF;
END $$;

-- 5. Partial indexes for Tuning Audit & Cam's export filters
CREATE INDEX IF NOT EXISTS idx_toogin_jams_is_ryans_version
    ON public.toogin_jams (is_ryans_version)
    WHERE is_ryans_version = TRUE;

CREATE INDEX IF NOT EXISTS idx_toogin_jams_jamzone_missing_lyrics
    ON public.toogin_jams (is_in_jamzone, jamzone_has_lyrics)
    WHERE is_in_jamzone = TRUE AND jamzone_has_lyrics = FALSE;
