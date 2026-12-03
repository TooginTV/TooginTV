# TooginTV (`toogintv.com`) — v4.1.5 Patch Release

Schema-alignment patch built on top of `v4.1.4` (`4.1update` branch) for **TooginTV** (Edmonton, Alberta — Permanent MDT `America/Edmonton`) on Vercel + Supabase.

## What's Fixed in v4.1.5
1. **Normalized `toogin_karaoke_queue` Migration (`sql/06_jamzone_chart_mapping_key.sql`):**
   - Removed nonexistent `song_name` and `artist` assignments from the `UPDATE public.toogin_karaoke_queue` block inside `sync_song_metadata_to_all_tables(bigint)`, eliminating `ERROR 42703: column "song_name" of relation "toogin_karaoke_queue" does not exist`.
   - Preserves `RETURNS JSONB`, `v_privileged` guard, `REVOKE`/`GRANT` permissions, `trg_propagate_jams_update`, and `jamzone_chart_mapping_key` across all 5 tables.
2. **UUID String ID Handling (`karaoke/queue.html`):**
   - Replaced every `Number(...)` cast on `toogin_karaoke_queue.id` (which is `uuid`, `gen_random_uuid()`) with `String(...)` and quoted inline `onclick` arguments so **Stage**, **Done**, **Charts**, **Remove**, and **Call Next Singer** buttons work cleanly.
3. **Chronological Live Queue Ordering (`created_at ASC`):**
   - Switched `toogin_karaoke_queue` queries across `karaoke/queue.html`, `karaoke/karaoke.html`, `karaoke/hub.html`, `karaoke/obs-live-9k4m2x8v.html`, and `karaoke/obs-stage-4n8v2x6k.html` from `.order("id", { ascending: true })` (random UUIDv4 order) to `.order("created_at", { ascending: true })`.
   - Kept `toogin_tuesday_queue` ordered by `id ASC` (`bigint` identity).
4. **Normalized Queue Reads & Inserts (`karaoke/karaoke.html`, `karaoke/queue.html`, `karaoke/hub.html`):**
   - Stripped `song_name` and `artist` from `toogin_karaoke_queue` inserts in `karaoke.html` (`submitQueueSignup`) and `queue.html` (`addWalkup`).
   - Updated `hub.html` (`loadPulse`) to select `id, song_id, performer_name, status, toogin_active_karaoke(song_name, artist)` instead of nonexistent `song_name`/`singer_name`.
   - Enriched `karaoke.html` `QUEUE_ROWS` from `ACTIVE_SONGS` so the live pulse banner displays real song titles and artists.

## Deployment Checklist (`4.1update` Branch)
1. Unpack `toogintv.com_v4.1.5_patch_bundle_part01.txt` through `part05.txt` over your `v4.1.4` working tree on branch `4.1update`:
   ```powershell
   unp toogintv.com_v4.1.5_patch_bundle_part01.txt -o C:\Users\rem\Documents\GitHub\TooginTV -f
   ```
2. Run `sql/06_jamzone_chart_mapping_key.sql` in the **Supabase SQL Editor** (idempotent, safe to re-run).
3. Commit and push `4.1update` to GitHub for Vercel preview/production deployment (zero `.env` files; all API secrets remain in Vercel Environment Variables).
4. Smoke test:
   - Run `SELECT public.sync_song_metadata_to_all_tables(NULL);` in Supabase SQL Editor and confirm a 4-key JSONB response with zero errors.
   - Sign up a test song on `karaoke/karaoke.html` and verify chronological `created_at ASC` order and working **Stage** / **Done** / **Charts** / **✕** buttons on `karaoke/queue.html`.
   - Confirm Band Hub (`karaoke/hub.html`) live pulse and OBS views (`obs-live-9k4m2x8v.html`, `obs-stage-4n8v2x6k.html?source=live`) display the active singer and song cleanly.

<!-- BEGIN_CODE_CONTEXT_MAP -->
## Codebase Context Map

> Auto-generated architectural index for non-code chats (plaintext v4.2 standard).

### Patch File Tree
```text
toogintv.com/
|-- karaoke/
|   |-- hub.html
|   |-- karaoke.html
|   |-- obs-live-9k4m2x8v.html
|   |-- obs-stage-4n8v2x6k.html
|   `-- queue.html
|-- sql/
|   `-- 06_jamzone_chart_mapping_key.sql
`-- README.md
```

### File Context Summary
| File | Version | Role | Interactions |
|---|---|---|---|
| `sql/06_jamzone_chart_mapping_key.sql` | 4.1.5 | Idempotent migration adding `jamzone_chart_mapping_key` to all 5 tables and upgrading `sync_song_metadata_to_all_tables` + `trg_propagate_jams_update` for normalized `toogin_karaoke_queue`. | Run after `sql/01`–`05` in Supabase SQL Editor; triggered on `toogin_jams` UPDATE. |
| `karaoke/hub.html` | 4.1.5 | Band/Admin backstage hub with joined `toogin_active_karaoke(song_name, artist)` live pulse ordered by `created_at ASC`. | Reads `toogin_profiles`, `toogin_active_karaoke`, `toogin_karaoke_queue`, `toogin_tuesday_queue`. |
| `karaoke/obs-live-9k4m2x8v.html` | 4.1.5 | Transparent OBS Browser Source overlay for Live Karaoke ordered by `created_at ASC` and enriched from `toogin_active_karaoke`. | Subscribes to `toogin_karaoke_queue` and `toogin_active_karaoke` via `TooginMusic.subscribeDualRealtime`. |
| `karaoke/karaoke.html` | 4.1.5 | Public song list & signup page submitting normalized `toogin_karaoke_queue` rows (`song_id`, `jamzone_chart_mapping_key`, `performer_name`, `status`) and enriching pulse rows from `ACTIVE_SONGS`. | Reads `toogin_active_karaoke`, `toogin_karaoke_queue`, `toogin_profiles`; inserts into `toogin_karaoke_queue`. |
| `karaoke/queue.html` | 4.1.5 | Public Bar TV lineup + Band/Admin stage deck using UUID string IDs, `created_at ASC` ordering, and normalized walk-up inserts. | Reads/writes `toogin_karaoke_queue`; reads `toogin_active_karaoke` and `toogin_lyrics`. |
| `karaoke/obs-stage-4n8v2x6k.html` | 4.1.5 | Horizontal 50/50 Stage Split View synced to Live Show (`created_at ASC`) or Tuesday Tech Trial (`id ASC`) with transparent/hideable lyrics and dual chart panes. | Read-only Realtime sync on `toogin_karaoke_queue`, `toogin_tuesday_queue`, `toogin_active_karaoke`, `toogin_lyrics`. |
| `README.md` | 4.1.5 | v4.1.5 release notes, deployment checklist, and Codebase Context Map. | Standalone copy also stored in `/projects/toogin_karaoke/README.md`. |
<!-- END_CODE_CONTEXT_MAP -->
