-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/11_tuesday_queue_position.sql
-- Version: 4.3.3
-- Role:
--   Adds persistent queue_position ordering to public.toogin_tuesday_queue so
--   Tuesday Tech Trial Console (karaoke/tuesday.html), OBS Trial HUD
--   (karaoke/obs-trial-7p3r6w2q.html), and Cardputer (TooginQueue_ADV.ino)
--   support Move Up / Move Down / Bump to #1 in lockstep.
-- Interactions:
--   - Idempotent: safe to re-run in the Supabase SQL Editor.
--   - Auto-assigns MAX(queue_position) + 10 on INSERT when queue_position is NULL.
-- Layout: sql/11_tuesday_queue_position.sql
-- ============================================================================

ALTER TABLE public.toogin_tuesday_queue
  ADD COLUMN IF NOT EXISTS queue_position integer;

UPDATE public.toogin_tuesday_queue
SET queue_position = id * 10
WHERE queue_position IS NULL;

CREATE OR REPLACE FUNCTION public.toogin_tuesday_queue_assign_position()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.queue_position IS NULL THEN
    SELECT COALESCE(MAX(queue_position), 0) + 10
    INTO NEW.queue_position
    FROM public.toogin_tuesday_queue;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_toogin_tuesday_queue_assign_position
  ON public.toogin_tuesday_queue;

CREATE TRIGGER trg_toogin_tuesday_queue_assign_position
  BEFORE INSERT ON public.toogin_tuesday_queue
  FOR EACH ROW
  EXECUTE FUNCTION public.toogin_tuesday_queue_assign_position();

CREATE INDEX IF NOT EXISTS idx_toogin_tuesday_queue_position
  ON public.toogin_tuesday_queue (queue_position ASC, id ASC);
