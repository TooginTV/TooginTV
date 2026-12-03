# TooginTV (`toogintv.com`) — v4.1.6 Audit-Fix Patch Release

Audit-remediation patch built on top of `v4.1.5` (`4.1update` branch) for **TooginTV** (Edmonton, Alberta — Permanent MDT `America/Edmonton`) on Vercel + Supabase.

## What's Fixed in v4.1.6
1. **Mirrored `spotify_uri` on `toogin_active_karaoke` (`sql/07_active_karaoke_spotify_uri.sql`):**
   - Idempotently adds `spotify_uri TEXT NOT NULL DEFAULT ''` to `public.toogin_active_karaoke`.
   - Upgrades `public.sync_song_metadata_to_all_tables(bigint)` (preserving `RETURNS JSONB`, `v_privileged` guard, `REVOKE`/`GRANT`, and normalized `toogin_karaoke_queue` handling) to mirror `toogin_jams.spotify_uri` into `toogin_active_karaoke` and runs an immediate backfill so direct Spotify track links work on `karaoke/karaoke.html`.
2. **Checked Stage-Transition Updates (`karaoke/queue.html`):**
   - Validates `{ error: clearErr }` on every intermediate `status: "completed"` update in `setRowStatus()` and `advanceNextSinger()` before promoting the next singer to `on_stage`, preventing duplicate simultaneous `on_stage` rows on transient network or RLS errors.
3. **Live Realtime Pulse & Error Surfacing (`karaoke/hub.html`):**
   - Wires `TooginMusic.subscribeDualRealtime` across `toogin_active_karaoke`, `toogin_karaoke_queue`, and `toogin_tuesday_queue` (with clean teardown on sign-out / `beforeunload`) so the Backstage Hub Live Pulse updates in real time without manual reloads.
   - Surfaces any Supabase query errors cleanly in `#hubToast` and `#pulsePill`.
4. **Stage Split View Copy Feedback & Version Parity (`karaoke/obs-stage-4n8v2x6k.html`, `js/config.js`):**
   - Adds a visible `✓ Copied URL!` button-text and color flash on `#btnCopyStageUrl` in `karaoke/obs-stage-4n8v2x6k.html`.
   - Bumps `window.TOOGIN_CONFIG.VERSION` to `"4.1.6"` in `js/config.js` for consistent version reporting across all pages.

## Deployment Checklist (`4.1update` Branch)
1. Unpack `toogintv.com_v4.1.6_patch_bundle_part01.txt` through `part04.txt` over your `v4.1.5` working tree on branch `4.1update`:
   ```powershell
   unp toogintv.com_v4.1.6_patch_bundle_part01.txt -o C:\Users\rem\Documents\GitHub\TooginTV -f
   ```
2. Run `sql/07_active_karaoke_spotify_uri.sql` in the **Supabase SQL Editor** (idempotent, safe to re-run after `sql/06_jamzone_chart_mapping_key.sql`).
3. Commit and push `4.1update` to GitHub for Vercel preview/production deployment (zero `.env` files; all API secrets remain in Vercel Environment Variables).
4. Smoke test:
   - Run `SELECT public.sync_song_metadata_to_all_tables(NULL);` in Supabase SQL Editor and confirm a 4-key JSONB response with `spotify_uri` populated on `toogin_active_karaoke`.
   - Verify direct Spotify track links on `karaoke/karaoke.html` open `https://open.spotify.com/track/<id>`.
   - Verify Live Pulse updates automatically in `karaoke/hub.html` when advancing a singer on `karaoke/queue.html`.
   - Click **Copy Configured URL** inside the Gear panel on `karaoke/obs-stage-4n8v2x6k.html` and confirm the `✓ Copied URL!` flash.

<!-- BEGIN_CODE_CONTEXT_MAP -->
## Codebase Context Map

> Auto-generated architectural index for non-code chats (plaintext v4.2 standard).

### Patch File Tree
```text
toogintv.com/
|-- js/
|   `-- config.js
|-- karaoke/
|   |-- hub.html
|   |-- obs-stage-4n8v2x6k.html
|   `-- queue.html
|-- sql/
|   `-- 07_active_karaoke_spotify_uri.sql
`-- README.md
```

### File Context Summary
| File | Version | Role | Interactions |
|---|---|---|---|
| `sql/07_active_karaoke_spotify_uri.sql` | 4.1.6 | Idempotent migration adding `spotify_uri` to `toogin_active_karaoke` and upgrading `sync_song_metadata_to_all_tables` to mirror it from `toogin_jams`. | Run after `sql/06_jamzone_chart_mapping_key.sql` in Supabase SQL Editor; triggered on `toogin_jams` UPDATE. |
| `js/config.js` | 4.1.6 | Shared public client-side configuration (`VERSION: "4.1.6"`, publishable Supabase config, Edmonton MDT, Void dark mode) and singleton Supabase client factory. | Loaded before root and `/karaoke/*.html` scripts; exports `window.TOOGIN_CONFIG` and `window.getTooginSupabase()`. |
| `karaoke/hub.html` | 4.1.6 | Band/Admin backstage hub with `TM.subscribeDualRealtime` live pulse updates (`created_at ASC` + joined `toogin_active_karaoke`) and `#hubToast` error surfacing. | Reads `toogin_profiles`, `toogin_active_karaoke`, `toogin_karaoke_queue`, `toogin_tuesday_queue`. |
| `karaoke/queue.html` | 4.1.6 | Public Bar TV lineup + Band/Admin stage deck using UUID string IDs, `created_at ASC` ordering, normalized walk-up inserts, and checked intermediate `completed` updates before promoting `on_stage`. | Reads/writes `toogin_karaoke_queue`; reads `toogin_active_karaoke` and `toogin_lyrics`. |
| `karaoke/obs-stage-4n8v2x6k.html` | 4.1.6 | Horizontal 50/50 Stage Split View synced to Live Show (`created_at ASC`) or Tuesday Tech Trial (`id ASC`) with visible `✓ Copied URL!` feedback in Gear panel. | Read-only Realtime sync on `toogin_karaoke_queue`, `toogin_tuesday_queue`, `toogin_active_karaoke`, `toogin_lyrics`. |
| `README.md` | 4.1.6 | v4.1.6 audit-fix release notes, deployment checklist, and Codebase Context Map. | Standalone copy also stored in `/projects/toogin_karaoke/README.md`. |
<!-- END_CODE_CONTEXT_MAP -->
