-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/10_atomic_stage_and_queue_guards.sql
-- Version: 4.3.2
-- Role:
--   Atomic transactional RPCs and partial unique indexes eliminating multi-client
--   race conditions on:
--     1. public.toogin_karaoke_queue (at most 1 on_stage row; unique active
--        (song_id, performer_name) per queued/on_stage entry; atomic stage
--        transition & advance_next_singer RPCs).
--     2. public.toogin_tuesday_queue (at most 1 on_stage row; atomic stage
--        transition RPC).
--     3. public.toogin_active_karaoke (atomic transactional replace RPC so
--        audience songbooks never observe an empty table mid-graduation).
-- Interactions:
--   - Relies on public.is_toogin_admin() and public.is_toogin_band_or_admin()
--     from sql/03_profiles_helpers_and_rls.sql.
--   - Called by karaoke/queue.html, karaoke/tuesday.html, and karaoke/voting.html.
--   - Idempotent: safe to re-run in the Supabase SQL Editor.
-- Layout: sql/10_atomic_stage_and_queue_guards.sql
-- ============================================================================

-- 1. Partial unique indexes (normalize any accidental duplicate on_stage rows first)
WITH ranked_live AS (
    SELECT id, row_number() OVER (ORDER BY created_at ASC, id ASC) AS rn
    FROM public.toogin_karaoke_queue
    WHERE status = 'on_stage'
)
UPDATE public.toogin_karaoke_queue q
SET status = 'completed'
FROM ranked_live r
WHERE q.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_toogin_karaoke_queue_single_on_stage
    ON public.toogin_karaoke_queue ((1))
    WHERE status = 'on_stage';

CREATE UNIQUE INDEX IF NOT EXISTS uq_toogin_karaoke_queue_active_singer_song
    ON public.toogin_karaoke_queue (song_id, lower(trim(performer_name)))
    WHERE status IN ('queued', 'on_stage');

WITH ranked_tue AS (
    SELECT id, row_number() OVER (ORDER BY id ASC) AS rn
    FROM public.toogin_tuesday_queue
    WHERE status = 'on_stage'
)
UPDATE public.toogin_tuesday_queue t
SET status = 'completed', completed_at = COALESCE(t.completed_at, now())
FROM ranked_tue r
WHERE t.id = r.id AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_toogin_tuesday_queue_single_on_stage
    ON public.toogin_tuesday_queue ((1))
    WHERE status = 'on_stage';

-- 2. Atomic RPC: public.toogin_set_karaoke_stage(p_row_id, p_next_status)
CREATE OR REPLACE FUNCTION public.toogin_set_karaoke_stage(
    p_row_id text,
    p_next_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target record;
BEGIN
    IF NOT public.is_toogin_band_or_admin() THEN
        RAISE EXCEPTION 'Forbidden: band or admin role required' USING ERRCODE = '42501';
    END IF;

    IF p_next_status NOT IN ('queued', 'on_stage', 'completed', 'done', 'skipped') THEN
        RAISE EXCEPTION 'Invalid status: %', p_next_status USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('toogin_karaoke_queue_stage'));

    SELECT * INTO v_target
    FROM public.toogin_karaoke_queue
    WHERE id::text = p_row_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue row not found: %', p_row_id USING ERRCODE = 'P0002';
    END IF;

    IF p_next_status = 'on_stage' THEN
        UPDATE public.toogin_karaoke_queue
        SET status = 'completed'
        WHERE status = 'on_stage' AND id::text <> p_row_id;
    END IF;

    UPDATE public.toogin_karaoke_queue
    SET status = p_next_status
    WHERE id::text = p_row_id;

    RETURN jsonb_build_object('ok', true, 'id', p_row_id, 'status', p_next_status);
END;
$$;

GRANT EXECUTE ON FUNCTION public.toogin_set_karaoke_stage(text, text) TO authenticated;

-- 3. Atomic RPC: public.toogin_advance_karaoke_stage()
CREATE OR REPLACE FUNCTION public.toogin_advance_karaoke_stage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_next record;
BEGIN
    IF NOT public.is_toogin_band_or_admin() THEN
        RAISE EXCEPTION 'Forbidden: band or admin role required' USING ERRCODE = '42501';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('toogin_karaoke_queue_stage'));

    SELECT * INTO v_next
    FROM public.toogin_karaoke_queue
    WHERE status = 'queued'
    ORDER BY created_at ASC, id ASC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'empty');
    END IF;

    UPDATE public.toogin_karaoke_queue
    SET status = 'completed'
    WHERE status = 'on_stage';

    UPDATE public.toogin_karaoke_queue
    SET status = 'on_stage'
    WHERE id = v_next.id;

    RETURN jsonb_build_object(
        'ok', true,
        'id', v_next.id::text,
        'song_id', v_next.song_id,
        'performer_name', v_next.performer_name
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.toogin_advance_karaoke_stage() TO authenticated;

-- 4. Atomic RPC: public.toogin_set_tuesday_stage(p_row_id, p_next_status)
CREATE OR REPLACE FUNCTION public.toogin_set_tuesday_stage(
    p_row_id bigint,
    p_next_status text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_target record;
    v_now timestamptz := now();
BEGIN
    IF NOT public.is_toogin_band_or_admin() THEN
        RAISE EXCEPTION 'Forbidden: band or admin role required' USING ERRCODE = '42501';
    END IF;

    IF p_next_status NOT IN ('queued', 'prepping', 'on_stage', 'completed', 'done', 'skipped') THEN
        RAISE EXCEPTION 'Invalid status: %', p_next_status USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('toogin_tuesday_queue_stage'));

    SELECT * INTO v_target
    FROM public.toogin_tuesday_queue
    WHERE id = p_row_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tuesday queue row not found: %', p_row_id USING ERRCODE = 'P0002';
    END IF;

    IF p_next_status = 'on_stage' THEN
        UPDATE public.toogin_tuesday_queue
        SET status = 'completed', completed_at = v_now
        WHERE status = 'on_stage' AND id <> p_row_id;

        UPDATE public.toogin_tuesday_queue
        SET status = 'on_stage',
            stage_started_at = v_now,
            prep_started_at = COALESCE(prep_started_at, v_now)
        WHERE id = p_row_id;
    ELSIF p_next_status = 'prepping' THEN
        UPDATE public.toogin_tuesday_queue
        SET status = 'prepping',
            prep_started_at = COALESCE(prep_started_at, v_now),
            stage_started_at = NULL
        WHERE id = p_row_id;
    ELSIF p_next_status IN ('completed', 'done', 'skipped') THEN
        UPDATE public.toogin_tuesday_queue
        SET status = p_next_status,
            completed_at = v_now
        WHERE id = p_row_id;
    ELSE
        UPDATE public.toogin_tuesday_queue
        SET status = 'queued',
            prep_started_at = NULL,
            stage_started_at = NULL,
            completed_at = NULL
        WHERE id = p_row_id;
    END IF;

    RETURN jsonb_build_object('ok', true, 'id', p_row_id, 'status', p_next_status);
END;
$$;

GRANT EXECUTE ON FUNCTION public.toogin_set_tuesday_stage(bigint, text) TO authenticated;

-- 5. Atomic RPC: public.toogin_replace_active_karaoke(p_rows jsonb)
CREATE OR REPLACE FUNCTION public.toogin_replace_active_karaoke(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inserted integer := 0;
BEGIN
    IF NOT public.is_toogin_admin() THEN
        RAISE EXCEPTION 'Forbidden: admin role required' USING ERRCODE = '42501';
    END IF;

    IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) = 0 THEN
        RAISE EXCEPTION 'Refusing to replace active karaoke with an empty song list' USING ERRCODE = '22023';
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('toogin_active_karaoke_replace'));

    DELETE FROM public.toogin_active_karaoke WHERE song_id <> 0;

    INSERT INTO public.toogin_active_karaoke (
        song_id,
        song_name,
        artist,
        original_key,
        toogin_preferred_key,
        tuning_offset,
        bpm,
        is_ryans_version,
        jamzone_has_lyrics,
        jamzone_chart_mapping_key,
        spotify_uri
    )
    SELECT
        (r->>'song_id')::bigint,
        COALESCE(r->>'song_name', ''),
        COALESCE(r->>'artist', ''),
        COALESCE(r->>'original_key', ''),
        COALESCE(r->>'toogin_preferred_key', ''),
        COALESCE(NULLIF(r->>'tuning_offset', ''), 'E Half Step'),
        CASE WHEN NULLIF(r->>'bpm', '') IS NOT NULL THEN (r->>'bpm')::numeric ELSE NULL END,
        COALESCE((r->>'is_ryans_version')::boolean, false),
        COALESCE((r->>'jamzone_has_lyrics')::boolean, false),
        COALESCE(r->>'jamzone_chart_mapping_key', ''),
        NULLIF(trim(COALESCE(r->>'spotify_uri', '')), '')
    FROM jsonb_array_elements(p_rows) AS r
    ON CONFLICT (song_id) DO UPDATE SET
        song_name = EXCLUDED.song_name,
        artist = EXCLUDED.artist,
        original_key = EXCLUDED.original_key,
        toogin_preferred_key = EXCLUDED.toogin_preferred_key,
        tuning_offset = EXCLUDED.tuning_offset,
        bpm = EXCLUDED.bpm,
        is_ryans_version = EXCLUDED.is_ryans_version,
        jamzone_has_lyrics = EXCLUDED.jamzone_has_lyrics,
        jamzone_chart_mapping_key = EXCLUDED.jamzone_chart_mapping_key,
        spotify_uri = COALESCE(EXCLUDED.spotify_uri, public.toogin_active_karaoke.spotify_uri);

    GET DIAGNOSTICS v_inserted = ROW_COUNT;
    RETURN jsonb_build_object('ok', true, 'count', v_inserted);
END;
$$;

GRANT EXECUTE ON FUNCTION public.toogin_replace_active_karaoke(jsonb) TO authenticated;
