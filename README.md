<!-- ========================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: README.md
Version: 4.2.2
Role: Master architecture overview, deployment checklist, and complete Codebase
      Context Map for TooginTV v4.2.2 (Band Instrument Profiles, 12x12 Stage
      HUD, Modular UI Components, Borderless Rotatable Charts, 1-11 Line
      Lyrics Prompter, and Admin Modular Wiring).
======================================================================== -->
# TooginTV (`toogintv.com`) — v4.2.2 Live-Band Karaoke & Stage HUD Suite

Full-band karaoke catalog, live pub queue, Band Instrument Profiles, and customizable 12x12 Stage HUD platform for **TooginTV** (Edmonton, Alberta — Permanent MDT `America/Edmonton`), deployed on **Vercel** + **Supabase** with zero frontend build step.

---

## What's New in v4.2.2

1. **Band Instrument Profiles & Automatic Standby Swap Cues (`karaoke/instruments.html`, `sql/08`):**
   * Stores per-musician guitars, basses, and stage rigs in `public.toogin_band_instruments` with Primary & Secondary tunings and stage notes.
   * Matches queued songs to Primary Tuning first, then Secondary Tuning, flashing a live **Rig Cue / NEXT SWAP** banner during Standby and between songs.
   * Live 5-Tuning Standby Cue Preview validates all 5 canonical tunings (`E Standard`, `Drop D Standard`, `E Half Step`, `Drop D Half Step`, `Drop B`) immediately as instruments are saved.
2. **Customizable 12x12 Stage HUD (`karaoke/obs-stage-4n8v2x6k.html`, `js/components/stage-hud-engine.js`):**
   * Full 12-column by 12-row CSS Grid canvas hosting 5 toggleable/resizable widgets (`Lyrics`, `Meta`, `Chart`, `Rig Cue`, `Up Next`) with a live color-coded minimap and hidden top-right Corner Dock + Gear Drawer.
   * Per-instrument layouts persist independently in `public.toogin_stage_layouts` (`Lead Guitar`, `Rhythm Guitar`, `Bass`, `Drums`, `Keyboard`, `Other`), plus one-click presets (`Rig + Cue`, `50/50 Split`, `Chart Focus`, `Drums`, `OBS Trans`) and bookmarkable URL export.
3. **3-Slot Borderless Rotatable Charts & Lead Guitar Fallback (`js/components/chart-viewer.js`, `chart-modal.js`, `song-editor-modal.js`):**
   * Supports dedicated `guitar_chart_*`, `lead_guitar_chart_*`, and `bass_chart_*` scans and text charts. `Lead Guitar` shows dedicated Lead charts when present and falls back automatically to Cam's standard Guitar chart in every case.
   * Picture-first default with borderless `.scan-rot-img-wrap` framing (zero black sidebars) and translucent floating left/right edge rotate buttons that auto-save 90-degree rotations to Supabase for Band/Admin users.
4. **Synced Lyrics Prompter (1–11 Lines + Line/Word Highlighting) (`js/components/lyrics-prompter.js`, `lyrics-modal.js`):**
   * Lookahead-weighted window supporting `1, 3, 5, 7, 9, 11` visible lines, Line-by-Line vs Word-by-Word highlighting, `[B]` backup vocals in Toogin Pink, optional transport bar hiding (`.hide-lrc-transport`), and 4/4 WebAudio click count-in.
5. **Modular Admin Console & Native Vercel ESM (`karaoke/admin.html`, `package.json`):**
   * Swaps legacy inline song/lyrics editors in `karaoke/admin.html` to `TooginSongEditorModal` (3-slot Rhythm/Lead/Bass), `TooginLyricsEditorModal`, `TooginChartModal`, and `TooginLyricsModal`, with full `lead_guitar_chart_*` catalog filtering, Tech Trial dispatch, and non-destructive CSV diff/export.
   * Adds root `package.json` (`"type": "module"`) so Vercel compiles `api/get-next-broadcast.js` and `api/get-twitch-vod.js` natively as ESM with zero build warnings.
6. **Uniform Light Mode Default & 200px Static Grain (`css/styles.css`, `js/config.js`):**
   * All interactive pages default to Light Mode (`toogintv-theme-v4`), while Stage/OBS overlays stay dark/transparent. All panels share a uniform `200x200` SVG static noise tile at `0.32` opacity.

---

## Deployment & Verification Checklist (`preview/v4.2-stage-grid-instruments` -> `main`)

1. **Supabase Migrations:** Ensure `sql/01` through `sql/08_band_instruments_and_lead_charts.sql` have been executed in order in the Supabase SQL Editor (all migrations are idempotent).
2. **Vercel Environment Variables (Zero `.env` Files):** Confirm `GOOGLE_CALENDAR_API_KEY`, `GOOGLE_CALENDAR_ID`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, and `TWITCH_BROADCASTER_ID` are set in Vercel Project Settings.
3. **Smoke Tests:**
   * Verify interactive pages default to Light Mode with uniform 200px static grain and zero console errors.
   * Enter a test instrument on `karaoke/instruments.html` and confirm the 5-Tuning Standby Cue Preview + Stage HUD Rig Cue update live.
   * Open `karaoke/obs-stage-4n8v2x6k.html`, sign in via the Gear Drawer, switch Instrument Profiles, and verify independent 12x12 layouts persist across reloads.
   * Open `karaoke/admin.html`, test **Chart** (`TooginChartModal`), **Play** (`TooginLyricsModal`), **Edit** (`TooginSongEditorModal` 3-slot scans), **Edit LRC** (`TooginLyricsEditorModal`), and Filtered CSV export (`lead_guitar_chart_*`).
   * Confirm Vercel deploy logs show zero ESM-to-CommonJS compilation warnings on `api/*.js`.

---

<!-- BEGIN_CODE_CONTEXT_MAP -->
## Codebase Context Map

### Repository Tree
```text
toogintv.com/
|-- package.json                                  # Native ESM marker ("type": "module") for Vercel api/*.js
|-- README.md                                     # Release overview, deployment checklist & codebase map (v4.2.2)
|-- CONTRACTS.md                                  # Locked schema, UI, component & Stage HUD contracts (v4.2.2)
|-- index.html, schedule.html, community.html, guests.html
|-- api/
|   |-- get-next-broadcast.js                     # Google Calendar next-broadcast serverless endpoint (ESM)
|   `-- get-twitch-vod.js                         # Latest Thursday Twitch VOD fallback endpoint (ESM)
|-- css/
|   `-- styles.css                                # Theme tokens, Light Mode default, 200x200 @ 0.32 static, .scan-rot-img-wrap
|-- js/
|   |-- config.js                                 # Publishable Supabase client singleton, Light Mode theme manager (v4.2.2)
|   |-- main.js                                   # Home/schedule/community countdown & Twitch/TikTok media embeds
|   |-- toogin-music.js                           # Shared music/tuning engine, Gear modal, instrument & layout helpers (v4.2.2)
|   `-- components/
|       |-- auth-modal.js                         # Shared Google/Email sign-in modal
|       |-- chart-viewer.js                       # Picture-first borderless rotatable chart viewer + Rig Cue banner
|       |-- chart-modal.js                        # Full-bleed modal wrapper around TooginChartViewer
|       |-- lyrics-prompter.js                    # Synced LRC prompter (1-11 lines, Line/Word HL, [B] pink, 4/4 click)
|       |-- lyrics-modal.js                       # Standalone synced Lyrics Prompter modal
|       |-- signup-modal.js                       # Karaoke song request / queue signup modal
|       |-- song-editor-modal.js                  # 3-slot (Guitar/Lead/Bass) song & chart editor modal
|       |-- lyrics-editor-modal.js                # toogin_lyrics LRC editor with LRCLIB fetch & .lrc upload
|       `-- stage-hud-engine.js                   # 12x12 CSS Grid Stage HUD engine, Gear Drawer, minimap & DB sync
|-- karaoke/
|   |-- index.html                                # Public Rendezvous Pub 49 live band karaoke event page
|   |-- karaoke.html                              # Public song catalog + Band quick Chart/Lyrics preview modals
|   |-- queue.html                                # Public Bar TV live queue + expandable Band Charts & Lyrics deck
|   |-- hub.html                                  # Band/Admin launchpad with Realtime Live Pulse
|   |-- instruments.html                          # Band Instrument Profiles console & 5-Tuning Standby Cue Preview
|   |-- tuesday.html                              # Band/Admin Tuesday Tech Trial Sandbox console
|   |-- crew.html                                 # Band/Crew mobile BPM/Key/Jamzone Key & 3-slot scan updater
|   |-- tuning.html                               # Band/Admin tuning & key audit table
|   |-- voting.html                               # Band/Admin voting pool & veto dashboard
|   |-- admin.html                                # Admin-only catalog, CSV diff/export, voting & modular modal hub
|   |-- obs-stage-4n8v2x6k.html                   # 12x12 Customizable Stage HUD (Gear Drawer + Corner Dock)
|   |-- obs-live-9k4m2x8v.html                    # Private Admin Live Karaoke OBS lower-third HUD
|   |-- obs-trial-7p3r6w2q.html                   # Private Admin Tuesday Tech Trial OBS HUD
|   `-- hud.html, tuesday-hud.html, nowplaying.html
`-- sql/
    |-- 01_catalog_columns_and_constraints.sql
    |-- 02_tuesday_queue_and_lyrics.sql
    |-- 03_profiles_helpers_and_rls.sql
    |-- 04_metadata_sync_and_realtime.sql
    |-- 05_verify_cam_profile.sql
    |-- 06_jamzone_chart_mapping_key.sql
    |-- 07_active_karaoke_spotify_uri.sql
    `-- 08_band_instruments_and_lead_charts.sql
```

### Core Subsystem Summary
| Path | Version | Role | Key Contracts |
|---|---|---|---|
| `package.json` | 4.2.2 | Root ESM declaration (`"type": "module"`). | Silences Vercel ESM->CJS warning on `api/*.js` with zero dependencies. |
| `css/styles.css` | 4.2.1 | Global design system & Light/Dark contrast rules. | `200x200` static grain (`opacity='0.32'`), borderless `.scan-rot-img-wrap`, `.scan-rot-btn`. |
| `js/config.js` | 4.2.2 | Publishable Supabase client & theme persistence. | `DEFAULT_THEME = "light"`, `toogintv-theme-v4`, permanent `America/Edmonton` MDT. |
| `js/toogin-music.js` | 4.2.2 | Shared music, tuning, Gear prefs & instrument engine. | Verbatim `formatJamzoneKey`, `matchInstrumentForSong`, `resolveChartForInstrument` (Cam fallback). |
| `js/components/*.js` | 4.2.1 | 9 modular UI/Stage HUD components. | Zero duplicate inline modals; shared across `karaoke/`, `queue/`, `tuesday/`, `crew/`, `admin/`, `obs-stage`. |
| `karaoke/instruments.html` | 4.2.0 | Band Instrument Profiles CRUD + 5-tuning preview. | Persists `toogin_band_instruments` (Primary & Secondary tunings + notes). |
| `karaoke/obs-stage-4n8v2x6k.html` | 4.2.1 | 12x12 Stage HUD shell + hidden Corner Dock & Gear Drawer. | Per-instrument DB layouts (`toogin_stage_layouts`), 5 presets, URL export. |
| `karaoke/admin.html` | 4.2.1 | Admin-only catalog, voting, CSV diff/export & RPC console. | Wired to `TooginSongEditorModal`, `TooginLyricsEditorModal`, `TooginChartModal`, `TooginLyricsModal`. |
| `sql/08_band_instruments_and_lead_charts.sql` | 4.2.0 | Adds `lead_guitar_chart_*`, `toogin_band_instruments`, `toogin_stage_layouts`. | Idempotent; upgrades `sync_song_metadata_to_all_tables` & triggers. |
<!-- END_CODE_CONTEXT_MAP -->
