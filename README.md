# TooginTV (`toogintv.com`) — v4.1.0 Full-Band Karaoke & Broadcast Web Suite

Complete Vercel-hosted and Supabase-backed web application suite for **TooginTV** (Edmonton, Alberta — permanent Mountain Daylight Time / MDT), supporting weekly **Toogin Thursday** broadcasts, **Tuesday Rehearsal** prep benchmarking, and live **Full-Band Karaoke** pub gigs (including **Sunday, December 13, 2026 at Rendezvous Pub 49**).

## Key Architecture & Standards (v4.1.0)

* **Zero `.env` Files / Platform Environment Variables:** Serverless endpoints (`/api/get-next-broadcast.js`, `/api/get-twitch-vod.js`) read credentials exclusively from Vercel platform environment variables (`GOOGLE_CALENDAR_API_KEY`, `GOOGLE_CALENDAR_ID`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `TWITCH_BROADCASTER_ID`). Client pages use strictly publishable Supabase config in `js/config.js` with zero `service_role` keys.
* **Sharp-Only (`#`) Musical Notation & 5 Canonical Guitar Tunings:** All chord charts, key transposition, and audit tooling default to sharp-only (`#`) notation (`C, C#, D, D#, E, F, F#, G, G#, A, A#, B`) and enforce five canonical guitar tunings:
  1. `E Standard` (`E A D G B E`)
  2. `Drop D Standard` (`D A D G B E`)
  3. `E Half Step` (`D# G# C# F# A# D#`)
  4. `Drop D Half Step` (`C# G# C# F# A# D#`)
  5. `Drop B` (`B F# B E G# C#`)
* **Void Dark-Mode Default & Brand Palette:** Dark Void surfaces (`#0b0b0d`, `#141417`) with Toogin Cyan (`#4ce0e4`), Toogin Pink (`#eb74ab`), and CRT Amber (`#ffb000`) accents, plus user-toggleable Light Mode synced via `localStorage` and `toogin_profiles.ui_preferences`.
* **Authentication & Role Protection:** Google OAuth + Email/Password exclusively (**Facebook SSO permanently removed**). Protected by Postgres RLS policies and `trg_protect_profile_roles` (preventing self-escalation of `is_admin` / `is_band_member`), plus non-blocking Supabase JS v2 auth bootstrap (`setTimeout` + `getSession()` + `AUTH_SYNC_SEQ`).
* **Zero-429 Spotify Integration:** Public pages (`karaoke/karaoke.html`, `karaoke/voting.html`, `karaoke/crew.html`) use direct Spotify Universal Links (`https://open.spotify.com/track/<id>` with search fallback) with zero rate-limiting iframes.
* **Synced WebAudio Click Engine, LRC Prompter & Rotated Charts:** `js/toogin-music.js` provides a 4-beat count-in & full-song WebAudio click engine (`30–300` decimal BPM), `[mm:ss.xx]` LRC parser (with `[B]` backup vocal highlighting in Toogin Pink), `sanitizeChartUrl`-guarded 90° rotated chart scans (`0/90/180/270`), ChordPro rendering, top-right Gear (`⚙️`) column customization, and dual-channel Realtime + polling (`subscribeDualRealtime`).

## Deployment Guide

### 1. Unpack the v4.1.0 Bundle Chain
Download `/projects/toogin_karaoke/toogintv.com_v4.1.0_bundle/` from Google Drive (as a `.zip` or folder of `.alnum.txt` parts) and unpack using `unpack_builder.py` (v4.1.1+):

```powershell
# Unpack directly from the downloaded Drive .zip or folder:
unp ./toogintv.com_v4.1.0_bundle/ -o ./toogintv-site -f

# Optional: seal locally with SHA-256 manifests for archival:
unp -s -R ./toogintv.com_v4.1.0_bundle/
```

### 2. Run Supabase SQL Migrations (In Order)
Execute `sql/01` through `sql/05` in the Supabase SQL Editor (all idempotent):
1. `sql/01_catalog_columns_and_constraints.sql` — `NUMERIC(6,2)` BPM (`30–300`), chart scan rotation (`0/90/180/270`), `is_ryans_version`, and `jamzone_has_lyrics` across catalog tables.
2. `sql/02_tuesday_queue_and_lyrics.sql` — `toogin_tuesday_queue` (with prep stopwatch trigger) and `toogin_lyrics` (`raw_lrc`, `parsed_lines`, `offset_ms`, `bpm_override`, `source`).
3. `sql/03_profiles_helpers_and_rls.sql` — `ui_preferences JSONB`, `trg_protect_profile_roles`, role helpers, and RLS policies.
4. `sql/04_metadata_sync_and_realtime.sql` — `sync_song_metadata_to_all_tables` RPC, auto-propagation trigger on `toogin_jams`, and Supabase Realtime publication hooks.
5. `sql/05_verify_cam_profile.sql` — Read-only verification check for Cam's Band + Admin profile flags.

### 3. Deploy to Vercel
Push the unpacked directory to your Vercel-connected Git repo and ensure the 5 server environment variables are configured in the Vercel dashboard (Google Calendar + Twitch Helix).

### 4. OBS Studio Browser Sources
* **Live Full-Band Karaoke HUD:** `https://www.toogintv.com/karaoke/hud.html?mode=lower&showNext=4`
* **Tuesday Rehearsal HUD:** `https://www.toogintv.com/karaoke/tuesday-hud.html?mode=lower&showNext=3`
* Optional query flags: `mode=lower|corner|stage`, `showNext=0..6`, `bg=dark` (opaque Void monitor backdrop), `showCta=0|1`.

<!-- BEGIN_CODE_CONTEXT_MAP -->
## Codebase Context Map

> Auto-generated architectural index for non-code chats (source bundles may be `.alnum`-encoded).

### Project File Tree
```text
toogintv.com/
|-- api/
|   |-- get-next-broadcast.js
|   `-- get-twitch-vod.js
|-- css/
|   `-- styles.css
|-- js/
|   |-- config.js
|   |-- main.js
|   `-- toogin-music.js
|-- karaoke/
|   |-- admin.html
|   |-- crew.html
|   |-- hud.html
|   |-- index.html
|   |-- karaoke.html
|   |-- queue.html
|   |-- tuesday-hud.html
|   |-- tuesday.html
|   |-- tuning.html
|   `-- voting.html
|-- sql/
|   |-- 01_catalog_columns_and_constraints.sql
|   |-- 02_tuesday_queue_and_lyrics.sql
|   |-- 03_profiles_helpers_and_rls.sql
|   |-- 04_metadata_sync_and_realtime.sql
|   `-- 05_verify_cam_profile.sql
|-- community.html
|-- guests.html
|-- index.html
|-- README.md
|-- schedule.html
`-- site.webmanifest
```

### File Context Summary
| File | Version | Role | Interactions |
|---|---|---|---|
| `api/get-next-broadcast.js` | 4.1.0 | Vercel serverless endpoint fetching the next scheduled TooginTV broadcast from Google Calendar using platform environment variables. | - Called by `js/main.js` (`GET /api/get-next-broadcast`) for the home page countdown timer. - Reads `GOOGLE_CALENDAR_API_KEY` and `GOOGLE_C… |
| `api/get-twitch-vod.js` | 4.1.0 | Vercel serverless endpoint fetching the latest Thursday Twitch VOD archive for TooginTV offline embed fallback using platform environment v… | - Called by `js/main.js` (`GET /api/get-twitch-vod`) when the live Twitch stream is offline. - Reads `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SEC… |
| `community.html` | 4.1.0 | Community hub introducing the Toogin philosophy ("creating music together with friends" / "So Toogin"), linking official Twitch & TikTok ch… | - Loads `css/styles.css`, `js/config.js`, and `js/main.js`. |
| `css/styles.css` | 4.1.0 | Shared Void dark-mode & light-mode design system, CSS custom properties, responsive header/navigation, panels, inputs, buttons, tabs, count… | - Loaded by root pages (`index.html`, `schedule.html`, `community.html`, `guests.html`) and all `/karaoke/*.html` pages. - Works seamlessly… |
| `guests.html` | 4.1.0 | Guest Musicians & Collaborators page outlining how Edmonton players and vocalists sit in on TooginTV streams and live-band karaoke gigs, in… | - Loads `css/styles.css`, `js/config.js`, and `js/main.js`. - Links to `karaoke/tuning.html`, `karaoke/tuesday.html`, and `karaoke/karaoke.… |
| `index.html` | 4.1.0 | Primary TooginTV landing page featuring Void dark-mode default branding, Rendezvous Pub 49 live full-band karaoke spotlight, Google Calenda… | - Loads `css/styles.css`, `js/config.js`, `js/main.js`, and Twitch Embed SDK. - `js/main.js` fetches `/api/get-next-broadcast` and `/api/ge… |
| `js/config.js` | 4.1.0 | Shared public client-side configuration and singleton Supabase client factory for root website pages and all `/karaoke/*.html` applications. | - Loaded before `js/main.js` on root pages and before page scripts on `/karaoke/*.html` pages. - Exposes `window.TOOGIN_CONFIG` and `window… |
| `js/main.js` | 4.1.0 | Root website interactive controller managing Void dark-mode default theme toggling, media tab switching (explicit triggerBtn), Twitch live … | - Loaded on root pages (`index.html`, `schedule.html`, `community.html`, `guests.html`) after `js/config.js`. - Calls `/api/get-next-broadc… |
| `js/toogin-music.js` | 4.1.0 | Shared client-side music theory, sharp-only default transposition, 5-tuning catalog helper, LRC parser, XSS-safe chord-chart renderer, Web … | - Loaded by all `/karaoke/*.html` pages (admin, tuesday, tuesday-hud, karaoke, queue, hud, voting, tuning, crew). - Persists preferences to… |
| `karaoke/admin.html` | 4.1.0 | Browser-safe Master Catalog, Voting Promotion, Chart Scan 90-degree Rotation, CSV Diff & Add Bulk Ingest/Export, Metadata Propagation RPC, … | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Uses `getTooginSupabase()` and `TooginMusic` (3 tuning displ… |
| `karaoke/crew.html` | 4.1.0 | Band & Crew Stage Metadata Quick-Updater & Personal Preference Console. Gated (`body.gate-locked`) to authenticated Band Members & Admins (… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Reads/Writes `toogin_jams`, `toogin_profiles` (own `performe… |
| `karaoke/hud.html` | 4.1.0 | Transparent OBS Studio Browser Source overlay for Live Full-Band Karaoke shows. Displays the live `on_stage` performer & song from `toogin_… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Subscribes to `toogin_karaoke_queue` and `toogin_active_kara… |
| `karaoke/index.html` | 4.1.0 | Unified directory & live status hub for the TooginTV v4.1.0 Full-Band Karaoke web suite. Shows live stage pulse, active song count, and rol… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Reads live counts from `toogin_active_karaoke`, `toogin_kara… |
| `karaoke/karaoke.html` | 4.1.0 | Public & Singer-Authenticated Full-Band Karaoke Song Catalog & Live Queue Signup Page. Displays the active gig setlist (`toogin_active_kara… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Reads `toogin_active_karaoke`, `toogin_karaoke_queue`, and `… |
| `karaoke/queue.html` | 4.1.0 | Live Full-Band Karaoke Show Queue & Stage Deck. Publicly viewable in real time for singers and audience (`Now On Stage`, `Up Next`, `Recent… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Reads/Writes `toogin_karaoke_queue` (write controls gated to… |
| `karaoke/tuesday-hud.html` | 4.1.0 | Transparent OBS Studio Browser Source overlay for Tuesday Rehearsal sessions. Displays the live `on_stage` or `prepping` track from `toogin… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Subscribes to `toogin_tuesday_queue` via `TooginMusic.subscr… |
| `karaoke/tuesday.html` | 4.1.0 | Tuesday Rehearsal & Sandbox Queue Console featuring quick catalog enqueueing, status workflow (queued -> prepping -> on_stage -> completed/… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Uses `getTooginSupabase()` and `TooginMusic` (`createClickEn… |
| `karaoke/tuning.html` | 4.1.0 | Guitar Tuning & Sharp-Only (#) Key Audit Console across `toogin_active_karaoke`, `toogin_voting_pool`, and full `toogin_jams` catalog. Visu… | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Reads `toogin_jams` (paginated), `toogin_active_karaoke`, `t… |
| `karaoke/voting.html` | 4.1.0 | Band & Crew Song Veto Voting Pool (`toogin_voting_pool` + `toogin_veto_votes`). Allows authenticated voters to preview candidate songs via … | - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`. - Reads `toogin_voting_pool`, `toogin_veto_votes`, and `toogin… |
| `schedule.html` | 4.1.0 | Broadcast & Live Event Schedule page for TooginTV featuring the live Google Calendar countdown, weekly Thursday livestream & Tuesday rehear… | - Loads `css/styles.css`, `js/config.js`, and `js/main.js`. - `js/main.js` fetches `/api/get-next-broadcast` to hydrate the countdown. |
| `site.webmanifest` | — | *(No STATEBLOCK HEADER)* | — |
| `sql/01_catalog_columns_and_constraints.sql` | 4.1.0 | Step 1 of 5 — Idempotent catalog & stage table column upgrades (`is_ryans_version`, `bpm NUMERIC(6,2)`, chart rotation), legacy INTEGER-to-… | - Run FIRST in Supabase SQL Editor before 02–05. - Alters `public.toogin_jams`, `public.toogin_voting_pool`, and `public.toogin_active_kara… |
| `sql/02_tuesday_queue_and_lyrics.sql` | 4.1.0 | Step 2 of 5 — Creates/upgrades `public.toogin_tuesday_queue` (Tuesday sandbox queue, HUD chart/rotation fields, and automatic prep-stopwatc… | - Run SECOND (after `01_catalog_columns_and_constraints.sql`). - Consumed by `karaoke/tuesday.html`, `karaoke/tuesday-hud.html`, `karaoke/h… |
| `sql/03_profiles_helpers_and_rls.sql` | 4.1.0 | Step 3 of 5 — Adds `toogin_profiles.ui_preferences`, installs SECURITY DEFINER role helpers (`is_toogin_admin`, `is_toogin_band_or_admin`),… | - Run THIRD (after `02_tuesday_queue_and_lyrics.sql`). - Eliminates any need for `service_role` keys in client browsers. - Open SELECT on q… |
| `sql/04_metadata_sync_and_realtime.sql` | 4.1.0 | Step 4 of 5 — Installs hardened `sync_song_metadata_to_all_tables` RPC (blocking anonymous callers while supporting SQL Editor/service_role… | - Run FOURTH (after `03_profiles_helpers_and_rls.sql`). - Invoked automatically on `toogin_jams` UPDATE and manually via the "Push Metadata… |
| `sql/05_verify_cam_profile.sql` | 4.1.0 | Step 5 of 5 — Strictly read-only post-migration verification checking Cam's (`cameronnathanboone@gmail.com`) Band/Admin role flags and conf… | - Run LAST (after `04_metadata_sync_and_realtime.sql`) in Supabase SQL Editor. - Performs ZERO writes; safe to re-run at any time as a heal… |

### Extracted `STATEBLOCK HEADER` Blocks

#### `api/get-next-broadcast.js`
```text
/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: api/get-next-broadcast.js
Version: 4.1.0
Role: Vercel serverless endpoint fetching the next scheduled TooginTV broadcast
      from Google Calendar using platform environment variables.
Interactions:
  - Called by `js/main.js` (`GET /api/get-next-broadcast`) for the home page
    countdown timer.
  - Reads `GOOGLE_CALENDAR_API_KEY` and `GOOGLE_CALENDAR_ID` from Vercel
    environment variables (never `.env` files).
Dependencies: Node 18+ global `fetch` and `AbortController`.
Layout: api/get-next-broadcast.js
================================================================================
*/
```

#### `api/get-twitch-vod.js`
```text
/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: api/get-twitch-vod.js
Version: 4.1.0
Role: Vercel serverless endpoint fetching the latest Thursday Twitch VOD archive
      for TooginTV offline embed fallback using platform environment variables.
Interactions:
  - Called by `js/main.js` (`GET /api/get-twitch-vod`) when the live Twitch
    stream is offline.
  - Reads `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, and `TWITCH_BROADCASTER_ID`
    from Vercel environment variables (never `.env` files).
Dependencies: Node 18+ global `fetch`, `AbortController`, `Intl.DateTimeFormat`.
Layout: api/get-twitch-vod.js
================================================================================
*/
```

#### `community.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: community.html
Version: 4.1.0
Route: https://www.toogintv.com/community.html
Role:
  Community hub introducing the Toogin philosophy ("creating music together with
  friends" / "So Toogin"), linking official Twitch & TikTok channels, and
  guiding viewers on joining chat, voting on songs, and singing live.
Interactions:
  - Loads `css/styles.css`, `js/config.js`, and `js/main.js`.
Dependencies: Google Fonts (`Inter`, `Montserrat`).
Layout: community.html
================================================================================
-->
```

#### `css/styles.css`
```text
/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: css/styles.css
Version: 4.1.0
Role: Shared Void dark-mode & light-mode design system, CSS custom properties,
      responsive header/navigation, panels, inputs, buttons, tabs, countdown
      tiles, and OBS HUD transparency utilities across all root & /karaoke/ pages.
Interactions:
  - Loaded by root pages (`index.html`, `schedule.html`, `community.html`,
    `guests.html`) and all `/karaoke/*.html` pages.
  - Works seamlessly alongside Tailwind CDN utilities and `js/toogin-music.js`
    top-right Gear + Admin Hub dock.
Dependencies: Google Fonts (`Inter`, `Montserrat`).
Layout: css/styles.css
================================================================================
*/
```

#### `guests.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: guests.html
Version: 4.1.0
Route: https://www.toogintv.com/guests.html
Role:
  Guest Musicians & Collaborators page outlining how Edmonton players and
  vocalists sit in on TooginTV streams and live-band karaoke gigs, including
  the 5 canonical guitar tunings and sharp-only (#) chart conventions.
Interactions:
  - Loads `css/styles.css`, `js/config.js`, and `js/main.js`.
  - Links to `karaoke/tuning.html`, `karaoke/tuesday.html`, and `karaoke/karaoke.html`.
Dependencies: Google Fonts (`Inter`, `Montserrat`).
Layout: guests.html
================================================================================
-->
```

#### `index.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: index.html
Version: 4.1.0
Route: https://www.toogintv.com/
Role:
  Primary TooginTV landing page featuring Void dark-mode default branding,
  Rendezvous Pub 49 live full-band karaoke spotlight, Google Calendar broadcast
  countdown, and multi-tab media hub (Twitch live embed with Thursday VOD
  offline fallback, TikTok showcase, and direct Karaoke Suite quick-launch).
Interactions:
  - Loads `css/styles.css`, `js/config.js`, `js/main.js`, and Twitch Embed SDK.
  - `js/main.js` fetches `/api/get-next-broadcast` and `/api/get-twitch-vod`.
  - Links to `schedule.html`, `community.html`, `guests.html`, and `/karaoke/`.
Dependencies: Google Fonts (`Inter`, `Montserrat`), Twitch Embed v1 SDK.
Layout: index.html
================================================================================
-->
```

#### `js/config.js`
```text
/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/config.js
Version: 4.1.0
Role: Shared public client-side configuration and singleton Supabase client
      factory for root website pages and all `/karaoke/*.html` applications.
Interactions:
  - Loaded before `js/main.js` on root pages and before page scripts on
    `/karaoke/*.html` pages.
  - Exposes `window.TOOGIN_CONFIG` and `window.getTooginSupabase()`.
  - Contains strictly public/publishable client settings (zero secrets or
    service_role keys; server credentials live in Vercel environment variables).
Dependencies: Optional `@supabase/supabase-js` v2 loaded on karaoke pages.
Layout: js/config.js
================================================================================
*/
```

#### `js/main.js`
```text
/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/main.js
Version: 4.1.0
Role: Root website interactive controller managing Void dark-mode default theme
      toggling, media tab switching (explicit triggerBtn), Twitch live embed
      with Thursday VOD offline fallback, and leak-free broadcast countdown.
Interactions:
  - Loaded on root pages (`index.html`, `schedule.html`, `community.html`,
    `guests.html`) after `js/config.js`.
  - Calls `/api/get-next-broadcast` and `/api/get-twitch-vod`.
Dependencies: `js/config.js` (`window.TOOGIN_CONFIG`), optional Twitch Embed SDK.
Layout: js/main.js
================================================================================
*/
```

#### `js/toogin-music.js`
```text
/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/toogin-music.js
Version: 4.1.0
Role: Shared client-side music theory, sharp-only default transposition,
      5-tuning catalog helper, LRC parser, XSS-safe chord-chart renderer,
      Web Audio lookahead 4/4 BPM click/count-in scheduler, dual-channel
      Supabase Realtime subscriber, and universal top-right Gear + Admin Hub
      UI preference controller for all TooginTV karaoke & HUD pages.
Interactions:
  - Loaded by all `/karaoke/*.html` pages (admin, tuesday, tuesday-hud,
    karaoke, queue, hud, voting, tuning, crew).
  - Persists preferences to `localStorage` and `toogin_profiles.ui_preferences`.
  - Emits `window` CustomEvent `toogin:prefs-changed`.
Dependencies: Browser Web Audio API (optional for HUD click); Supabase JS v2
              passed into `hydrateFromProfile()` / `subscribeDualRealtime()`.
Layout: js/toogin-music.js
================================================================================
*/
```

#### `karaoke/admin.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/admin.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/admin.html
Role:
  Browser-safe Master Catalog, Voting Promotion, Chart Scan 90-degree Rotation,
  CSV Diff & Add Bulk Ingest/Export, Metadata Propagation RPC, Tuesday Queue
  Dispatch, and Timed Lyrics DB (`toogin_lyrics`) Admin Console.
  Access Gate: Strictly locked (`body.gate-locked`) to authenticated users with
  `is_admin === true` in `toogin_profiles` (zero `service_role` keys; Facebook
  SSO removed).
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Uses `getTooginSupabase()` and `TooginMusic` (3 tuning display modes,
    5 canonical guitar tunings, sharp-only `#` default transposition, Gear
    column customization, `parseLrc`, `sanitizeChartUrl`, `renderChartHtml`).
  - Reads/Writes: `toogin_profiles`, `toogin_jams`, `toogin_voting_pool`,
    `toogin_veto_votes`, `toogin_tuesday_queue`, `toogin_lyrics`, and calls
    `sync_song_metadata_to_all_tables` RPC.
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN, PapaParse 5.4.1 CDN.
Layout: karaoke/admin.html
================================================================================
-->
```

#### `karaoke/crew.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/crew.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/crew.html
Role:
  Band & Crew Stage Metadata Quick-Updater & Personal Preference Console.
  Gated (`body.gate-locked`) to authenticated Band Members & Admins
  (`is_band_member === true || is_admin === true`). Provides fast mobile/tablet
  edits for BPM (with built-in Tap Tempo), sharp-only (#) Keys, 5 canonical
  Guitar Tunings, chart scan 90-degree rotation, Ryan's Version / Jamzone
  Lyrics flags, and synced user `ui_preferences` in `toogin_profiles`.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Reads/Writes `toogin_jams`, `toogin_profiles` (own `performer_name` and
    `ui_preferences`), reads `toogin_active_karaoke`, `toogin_voting_pool`, and
    `toogin_tuesday_queue` for quick scope filtering.
  - Uses `TooginMusic` (`injectTopRightControls`, `hydrateFromProfile`,
    `setTuningDisplayMode`, `setAccidentalMode`, `formatKey`,
    `formatTuningBadge`, `getOriginalToTuningDelta`, `transposeChordToken`,
    `sanitizeChartUrl`, `escapeHtml`).
  - Google SSO + Email/Password auth only (Facebook SSO permanently removed).
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/crew.html
================================================================================
-->
```

#### `karaoke/hud.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/hud.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/hud.html
Role:
  Transparent OBS Studio Browser Source overlay for Live Full-Band Karaoke shows.
  Displays the live `on_stage` performer & song from `toogin_karaoke_queue`
  enriched with `toogin_active_karaoke` metadata (sharp-only # Key, canonical
  Guitar Tuning badge, BPM, Ryan's Version tag) plus an Up Next singer strip in
  Void dark glassmorphic styling.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Subscribes to `toogin_karaoke_queue` and `toogin_active_karaoke` via
    `TooginMusic.subscribeDualRealtime` (unauthenticated read-only; zero
    interactive chrome; `pointer-events: none`).
  - Query params: `?mode=lower|corner|stage`, `?showNext=4`, `?bg=dark`,
    `?showCta=1`.
Dependencies: Supabase JS v2 CDN.
Layout: karaoke/hud.html
================================================================================
-->
```

#### `karaoke/index.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/index.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/
Role:
  Unified directory & live status hub for the TooginTV v4.1.0 Full-Band Karaoke
  web suite. Shows live stage pulse, active song count, and role-aware quick
  launch cards for Singers, Band/Crew, OBS Broadcast HUDs, and Admins.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Reads live counts from `toogin_active_karaoke`, `toogin_karaoke_queue`,
    `toogin_tuesday_queue`, and role flags from `toogin_profiles`.
  - Uses `TooginMusic.injectTopRightControls` and `hydrateFromProfile`.
  - Google SSO + Email/Password auth only (Facebook SSO permanently removed).
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/index.html
================================================================================
-->
```

#### `karaoke/karaoke.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/karaoke.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/karaoke.html
Role:
  Public & Singer-Authenticated Full-Band Karaoke Song Catalog & Live Queue
  Signup Page. Displays the active gig setlist (`toogin_active_karaoke`) with
  instant search, 5-canonical-tuning filter, sharp-only (#) Key badges, direct
  Spotify Universal Links (zero rate-limiting iframes), live Now On Stage banner,
  and 1-click "Sing This!" signup into `toogin_karaoke_queue`.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Reads `toogin_active_karaoke`, `toogin_karaoke_queue`, and `toogin_profiles`;
    inserts singer requests into `toogin_karaoke_queue` and optionally updates
    the signed-in user's `performer_name` in `toogin_profiles`.
  - Uses `TooginMusic` (`injectTopRightControls`, `hydrateFromProfile`,
    `subscribeDualRealtime`, `formatKey`, `formatTuningBadge`,
    `getPageColumnState`, `escapeHtml`).
  - Google SSO + Email/Password auth only (Facebook SSO permanently removed).
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/karaoke.html
================================================================================
-->
```

#### `karaoke/queue.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/queue.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/queue.html
Role:
  Live Full-Band Karaoke Show Queue & Stage Deck. Publicly viewable in real time
  for singers and audience (`Now On Stage`, `Up Next`, `Recently Played`), while
  unlocking full stage workflow controls, walk-up singer entry, queue reordering,
  WebAudio click/LRC prompter, and rotated/transposable Guitar & Bass charts for
  authenticated Band Members and Admins.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Reads/Writes `toogin_karaoke_queue` (write controls gated to Band/Admin);
    reads `toogin_active_karaoke`, `toogin_jams` (chunked metadata fallback),
    and `toogin_lyrics`.
  - Uses `TooginMusic` (`injectTopRightControls`, `hydrateFromProfile`,
    `subscribeDualRealtime`, `createClickEngine`, `renderChartHtml`,
    `sanitizeChartUrl`, `formatTuningBadge`, `getPageColumnState`).
  - Companion OBS overlay: `karaoke/hud.html`.
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/queue.html
================================================================================
-->
```

#### `karaoke/tuesday-hud.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/tuesday-hud.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/tuesday-hud.html
Role:
  Transparent OBS Studio Browser Source overlay for Tuesday Rehearsal sessions.
  Displays the live `on_stage` or `prepping` track from `toogin_tuesday_queue`
  with sharp-only (#) Key, canonical Guitar Tuning badge, BPM, live ticking
  prep stopwatch, and Up Next queue strip in Void dark glassmorphic styling.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Subscribes to `toogin_tuesday_queue` via `TooginMusic.subscribeDualRealtime`
    (zero interactive chrome; `pointer-events: none` for clean OBS compositing).
  - Query params: `?mode=lower|corner|stage`, `?showNext=3`, `?bg=dark` (optional
    opaque Void background for standalone studio displays).
Dependencies: Supabase JS v2 CDN.
Layout: karaoke/tuesday-hud.html
================================================================================
-->
```

#### `karaoke/tuesday.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/tuesday.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/tuesday.html
Role:
  Tuesday Rehearsal & Sandbox Queue Console featuring quick catalog enqueueing,
  status workflow (queued -> prepping -> on_stage -> completed/skipped) with
  live prep-stopwatch tracking, WebAudio 4-beat count-in & full-song click
  engine synced to `toogin_lyrics` LRC prompter, and Guitar/Bass chord & scan
  chart viewer with 90-degree rotation and live sharp-only (#) transposition.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Uses `getTooginSupabase()` and `TooginMusic` (`createClickEngine`,
    `subscribeDualRealtime`, `renderChartHtml`, `sanitizeChartUrl`,
    `formatTuningBadge`, `getPageColumnState`, `injectTopRightControls`,
    `hydrateFromProfile`).
  - Reads `toogin_jams` and `toogin_lyrics`; reads/writes `toogin_tuesday_queue`
    (write controls gated to authenticated Band/Admin roles; read-only for guests).
  - Companion OBS overlay: `karaoke/tuesday-hud.html`.
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/tuesday.html
================================================================================
-->
```

#### `karaoke/tuning.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/tuning.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/tuning.html
Role:
  Guitar Tuning & Sharp-Only (#) Key Audit Console across `toogin_active_karaoke`,
  `toogin_voting_pool`, and full `toogin_jams` catalog. Visualizes breakdown
  across the 5 canonical TooginTV guitar tunings (E Standard, Drop D Standard,
  E Half Step, Drop D Half Step, Drop B), detects flat-notation drift, missing
  keys/BPM, and key-vs-tuning mismatches, and provides inline Band/Admin fixes
  plus 1-click metadata propagation RPC.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Reads `toogin_jams` (paginated), `toogin_active_karaoke`, `toogin_voting_pool`,
    and `toogin_profiles`; updates `toogin_jams` and invokes
    `sync_song_metadata_to_all_tables` RPC (write controls gated to Band/Admin).
  - Uses `TooginMusic` (`injectTopRightControls`, `hydrateFromProfile`,
    `subscribeDualRealtime`, `formatKey`, `formatTuningBadge`,
    `getOriginalToTuningDelta`, `transposeChordToken`, `getPageColumnState`,
    `escapeHtml`).
  - Google SSO + Email/Password auth only (Facebook SSO permanently removed).
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/tuning.html
================================================================================
-->
```

#### `karaoke/voting.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: karaoke/voting.html
Version: 4.1.0
Route: https://www.toogintv.com/karaoke/voting.html
Role:
  Band & Crew Song Veto Voting Pool (`toogin_voting_pool` + `toogin_veto_votes`).
  Allows authenticated voters to preview candidate songs via direct Spotify
  Universal Links (zero iframes), inspect sharp-only (#) Keys and canonical
  Guitar Tunings, toggle Veto votes in real time, and lets Admins promote
  passing songs straight into `toogin_active_karaoke` or reset voting rounds.
Interactions:
  - Loads `../css/styles.css`, `../js/config.js`, and `../js/toogin-music.js`.
  - Reads `toogin_voting_pool`, `toogin_veto_votes`, and `toogin_profiles`;
    inserts/deletes the signed-in user's votes in `toogin_veto_votes`; Admins
    can promote passing tracks into `toogin_active_karaoke` or clear vetoes.
  - Uses `TooginMusic` (`injectTopRightControls`, `hydrateFromProfile`,
    `subscribeDualRealtime`, `formatKey`, `formatTuningBadge`,
    `getPageColumnState`, `escapeHtml`).
  - Google SSO + Email/Password auth only (Facebook SSO permanently removed).
Dependencies: Tailwind CSS CDN, Supabase JS v2 CDN.
Layout: karaoke/voting.html
================================================================================
-->
```

#### `schedule.html`
```text
<!--
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: schedule.html
Version: 4.1.0
Route: https://www.toogintv.com/schedule.html
Role:
  Broadcast & Live Event Schedule page for TooginTV featuring the live Google
  Calendar countdown, weekly Thursday livestream & Tuesday rehearsal blocks
  in permanent Edmonton Mountain Daylight Time (MDT), and upcoming pub gigs.
Interactions:
  - Loads `css/styles.css`, `js/config.js`, and `js/main.js`.
  - `js/main.js` fetches `/api/get-next-broadcast` to hydrate the countdown.
Dependencies: Google Fonts (`Inter`, `Montserrat`).
Layout: schedule.html
================================================================================
-->
```

#### `sql/01_catalog_columns_and_constraints.sql`
```text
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
```

#### `sql/02_tuesday_queue_and_lyrics.sql`
```text
-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/02_tuesday_queue_and_lyrics.sql
-- Version: 4.1.0
-- Role: Step 2 of 5 — Creates/upgrades `public.toogin_tuesday_queue` (Tuesday
--       sandbox queue, HUD chart/rotation fields, and automatic prep-stopwatch
--       trigger) and `public.toogin_lyrics` (synced LRC + JSONB timed lines
--       with `bpm_override NUMERIC(6,2)` and `updated_at` trigger).
-- Interactions:
--   - Run SECOND (after `01_catalog_columns_and_constraints.sql`).
--   - Consumed by `karaoke/tuesday.html`, `karaoke/tuesday-hud.html`,
--     `karaoke/hud.html`, and `karaoke/admin.html`.
-- Dependencies: PostgreSQL 15+ / `public.toogin_jams(id)`.
-- Layout: sql/02_tuesday_queue_and_lyrics.sql
-- ============================================================================
```

#### `sql/03_profiles_helpers_and_rls.sql`
```text
-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/03_profiles_helpers_and_rls.sql
-- Version: 4.1.0
-- Role: Step 3 of 5 — Adds `toogin_profiles.ui_preferences`, installs
--       SECURITY DEFINER role helpers (`is_toogin_admin`, `is_toogin_band_or_admin`),
--       hardens `trg_protect_profile_roles` (INSERT + UPDATE privilege-escalation
--       guard), and applies browser-safe RLS policies across all 7 tables.
-- Interactions:
--   - Run THIRD (after `02_tuesday_queue_and_lyrics.sql`).
--   - Eliminates any need for `service_role` keys in client browsers.
--   - Open SELECT on queue/lyrics tables enables unauthenticated OBS HUD overlays.
-- Dependencies: PostgreSQL 15+ / Supabase Auth (`auth.uid()`, `auth.role()`).
-- Layout: sql/03_profiles_helpers_and_rls.sql
-- ============================================================================
```

#### `sql/04_metadata_sync_and_realtime.sql`
```text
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
```

#### `sql/05_verify_cam_profile.sql`
```text
-- ============================================================================
-- STATEBLOCK HEADER
-- Project: toogintv.com
-- File: sql/05_verify_cam_profile.sql
-- Version: 4.1.0
-- Role: Step 5 of 5 — Strictly read-only post-migration verification checking
--       Cam's (`cameronnathanboone@gmail.com`) Band/Admin role flags and
--       confirming all 7 RLS-enabled tables and Realtime publications exist.
-- Interactions:
--   - Run LAST (after `04_metadata_sync_and_realtime.sql`) in Supabase SQL Editor.
--   - Performs ZERO writes; safe to re-run at any time as a health check.
-- Dependencies: `public.toogin_profiles` and `pg_tables` / `pg_publication_tables`.
-- Layout: sql/05_verify_cam_profile.sql
-- ============================================================================
```

**Files without a `STATEBLOCK HEADER`:** `site.webmanifest`
<!-- END_CODE_CONTEXT_MAP -->
