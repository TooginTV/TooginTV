<!-- ========================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: CONTRACTS.md
Version: 4.2.2
Role: Locked interface, schema, theme, key-visibility, modular component,
      Vercel runtime, and 12x12 Stage HUD architecture contracts for the
      TooginTV web and Live-Band Karaoke suite.
Interactions:
  - Source of truth for root pages, /karaoke/*.html apps, package.json,
    api/*.js, js/config.js, js/main.js, js/toogin-music.js,
    js/components/*.js, css/styles.css, and sql/01..08 migrations.
======================================================================== -->
# TooginTV (`toogintv.com`) — Locked Interface & Architecture Contracts (v4.2.2)

> **Purpose:** Single plaintext source of truth for theme & static-grain defaults, key & column visibility rules, database tables/columns, queue ordering, modular JS component APIs, CSS tokens, access-control rules, 12x12 Stage HUD contracts, and Vercel ESM environment variables.

---

## 1. Platform, Runtime, Theme, Static Grain & Terminology Rules (CRITICAL)

* **Zero `.env` Files & Native ESM APIs:**
  * Root `package.json` declares `"type": "module"` so `api/get-next-broadcast.js` and `api/get-twitch-vod.js` run natively as Node 18+ ESM on Vercel with zero ESM-to-CommonJS compile warnings and zero npm dependencies.
  * Serverless endpoints read Vercel environment variables exclusively: `GOOGLE_CALENDAR_API_KEY`, `GOOGLE_CALENDAR_ID`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `TWITCH_BROADCASTER_ID`.
* **Zero Browser Service Keys:** `js/config.js` holds strictly publishable Supabase URL + anon key (`sb_publishable_...`). Auth providers: Google OAuth + Email/Password ONLY (Facebook SSO permanently removed).
* **Timezone:** Permanent Edmonton Mountain Daylight Time (`America/Edmonton`, label `MDT`).
* **Logo:** `/tooginlogo.png` (fallback `https://www.toogintv.com/tooginlogo.png`) wrapped in `.logo-badge-wrap` across karaoke pages.
* **Terminology:** Always use **"Tech Trial"** / **"Tech Trial Sandbox"** in all UI copy, titles, comments, and documentation.
* **Light Mode Default:**
  * The entire site defaults to **Light Mode** (`DEFAULT_THEME = "light"` in `js/config.js` and `js/main.js`; zero hardcoded `dark-mode` classes on interactive page `<body>` tags).
  * Pages switch to **Dark Mode** only when explicitly toggled by the user or cached in `localStorage["toogintv-theme-v4"] === "dark"`.
  * **Exempt Broadcast/Stage Overlays:** `obs-live-9k4m2x8v.html`, `obs-trial-7p3r6w2q.html`, `obs-stage-4n8v2x6k.html`, `hud.html`, `tuesday-hud.html`, `nowplaying.html` remain dark/transparent for OBS compositing.
* **Visual System & Uniform 200px Static Grain (v4.2.x):**
  * `--noise-bg` in `css/styles.css` uses a seamless `200x200` SVG `fractalNoise` tile (`baseFrequency='0.65'`, `numOctaves='3'`, `opacity='0.32'`) tiled via `background-size: 200px 200px !important; background-repeat: repeat !important;` across `.card`, `.toogin-panel`, `.stage-widget`, and `.gear-drawer`.
  * Palette: Toogin Cyan (`#4ce0e4`), Toogin Pink (`#eb74ab`), CRT Amber (`#ffb000`), with `body:not(.dark-mode)` contrast overrides in `css/styles.css`.

---

## 2. Key Display, Column Visibility & Instrument Mapping Contracts

* **Jamzone Key (`jamzone_chart_mapping_key`) — Primary Visible Key & Verbatim Rendering:**
  * Primary key column across `karaoke/karaoke.html` (including **Sing This!** modal) and backstage tables (`admin.html`, `tuning.html`, `voting.html`, `queue.html`, `tuesday.html`, `crew.html`).
  * **Role-Aware Label on `karaoke/karaoke.html`:** Displays as **"Key"** (`KEY ...`) for public guests/singers and **"Jamzone Key"** (`JAMZONE ...`) for Band Members and Admins via `bandLabel`.
  * `TooginMusic.formatJamzoneKey(raw)` renders `jamzone_chart_mapping_key` **verbatim** (preserving `#` and `b` exactly as entered), completely unaffected by `tuningDisplayMode`.
* **Original Key (`original_key`) & Toogin Preferred Key (`toogin_preferred_key`) — Hidden by Default:**
  * `orig_key` / `orig`, `pref_key` / `pref`, and `expected` (`tuning.html`) carry `defaultHidden: true` and `bandOnly: true` (`PREFS_SCHEMA_VER = 2`). Toggleable inside the Gear modal for authenticated Band Members / Admins only.
  * `TM.formatTuningBadge(originalKey, tuningOffset)` omits any transposed key prefix when `originalKey` is empty or hidden and hides the `(-1 semi)` / `(0 semi)` semitone difference suffix on guitar tuning badges to avoid show-day confusion; `TM.buildTuningOptionsHtml(val)` maps legacy aliases (`D# Standard (-1)`, `Drop D`, etc.) and preserves non-canonical tunings so selects never snap to `E Standard`.
* **Canonical 5 Guitar Tunings & Live Instrument Profiles (`sql/08`):**
  * Canonical tunings: `E Standard`, `Drop D Standard`, `E Half Step`, `Drop D Half Step`, `Drop B`.
  * Stage roles (`TooginMusic.INSTRUMENT_TYPES`): `Lead Guitar`, `Rhythm Guitar`, `Bass`, `Drums`, `Keyboard`, `Other`.
  * `TooginMusic.matchInstrumentForSong(instruments, role, songTuning)` matches `primary_tuning` first, then `secondary_tuning` (returning `matchType: "primary" | "secondary" | "fallback" | "none"` plus tuning note) for automatic Standby & NEXT SWAP cues.
  * **Lead Guitar vs. Rhythm Guitar Chart Fallback:** `Lead Guitar` loads `lead_guitar_chart_*` when present and always falls back automatically to Cam's standard `guitar_chart_*`; `Bass` loads `bass_chart_*` and falls back to `guitar_chart_*`.

---

## 3. Access-Control Matrix

* **Public (No Login Required):** `index.html`, `schedule.html`, `community.html`, `guests.html`, `karaoke/index.html`, `karaoke/karaoke.html` (Band/Admin-only Chart/Lyrics buttons, Tags, Voting Pool, Band Hub hidden for public guests), `karaoke/queue.html` (zero-button Bar TV lineup `#`, `Singer`, `Song & Artist`).
* **Band / Admin Gate-Locked (`body.gate-locked`, `is_band_member === true || is_admin === true`):**
  * `karaoke/hub.html`, `karaoke/instruments.html`, `karaoke/voting.html`, `karaoke/tuesday.html`, `karaoke/tuning.html`, `karaoke/crew.html`.
* **Admin-Only (`is_admin === true`):** `karaoke/admin.html` + private OBS HUD links (`obs-live-9k4m2x8v.html`, `obs-trial-7p3r6w2q.html`).
* **Private Read-Only Stage & OBS Routes:** `karaoke/obs-stage-4n8v2x6k.html` (12x12 Stage HUD; optional sign-in inside Gear Drawer unlocks per-instrument DB sync & scan rotation persistence), `karaoke/nowplaying.html`.

---

## 4. Database Schema, Queue Ordering & RPC Contracts

Migration order: `sql/01` -> `sql/02` -> `sql/03` -> `sql/04` -> `sql/05` -> `sql/06_jamzone_chart_mapping_key.sql` -> `sql/07_active_karaoke_spotify_uri.sql` -> `sql/08_band_instruments_and_lead_charts.sql`.

* **`public.toogin_jams` & Propagated Tables (`sql/04`, `06`, `07`, `08`):**
  * Includes `guitar_chart_{text,url,rotation}`, `lead_guitar_chart_{text,url,rotation}`, `bass_chart_{text,url,rotation}`, `jamzone_chart_mapping_key`, and `spotify_uri`, propagated via `trg_propagate_jams_update` and `sync_song_metadata_to_all_tables`.
* **`public.toogin_band_instruments` (`sql/08`):**
  * Columns: `instrument_id text` (unique per `uid`), `instrument_type text`, `uid uuid` (FK -> `auth.users`), `instrument_description text`, `primary_tuning text`, `primary_tuning_note text`, `secondary_tuning text`, `secondary_tuning_note text`, `created_at`, `updated_at`. RLS: Band/Admin read/manage own profiles; Admins manage all.
* **`public.toogin_stage_layouts` (`sql/08`):**
  * Columns: `uid uuid`, `instrument_type text`, `layout_json jsonb`, `updated_at timestamptz`, `PRIMARY KEY (uid, instrument_type)`. Persists per-instrument 12x12 grid geometry, `transparentBg`, `hideLyricsTransport`, `chartViewMode`, `lyricsVisibleLines`, `lyricsHighlightMode`, `source`, and `preset`.
* **Normalized Live Queue (`public.toogin_karaoke_queue`):**
  * Columns: `id uuid`, `song_id bigint` (FK -> `toogin_active_karaoke(song_id)`), `user_id uuid`, `performer_name text NOT NULL`, `requested_key_offset integer`, `status text`, `created_at timestamptz`, `jamzone_chart_mapping_key text NOT NULL DEFAULT ''`.
  * **Absent Columns (NEVER read/write directly):** `queue_position`, `song_name`, `artist`, `singer_name`. Always enrich from `toogin_active_karaoke`, use `String(id)`, and order strictly by `.order("created_at", { ascending: true })`.
* **Tuesday Tech Trial Queue (`public.toogin_tuesday_queue`):** `id bigint` ordered strictly by `.order("id", { ascending: true })`.
* **Timed Lyrics (`public.toogin_lyrics`):** Keyed on `(song_id, variant_label)` with `raw_lrc`, `parsed_lines jsonb`, `offset_ms`, `bpm_override`, `source`.

---

## 5. Modular Client JS & Stage HUD Contracts (v4.2.2)

* **`js/config.js` (`window.TOOGIN_CONFIG`):** `VERSION = "4.2.2"`, `DEFAULT_THEME = "light"`, `THEME_STORAGE_KEY = "toogintv-theme-v4"`, `LOGO_URL = "/tooginlogo.png"`, `BROADCAST_TZ = "America/Edmonton"`; exports `getTooginSupabase`, `applyTooginTheme`, `toggleTooginTheme`; dispatches `"toogin:theme-changed"`.
* **`js/toogin-music.js` (`window.TooginMusic`):** `VERSION = "4.2.2"`, `STORAGE_KEY = "toogintv_ui_prefs_v4"`, `PREFS_SCHEMA_VER = 2`; dispatches `"toogin:prefs-changed"`. Provides `INSTRUMENT_TYPES`, `getInstrumentType`, `setInstrumentType`, `getChartViewMode`, `setChartViewMode`, `getStageLayoutForInstrument`, `setStageLayoutForInstrument`, `hydrateStageLayoutsFromDb`, `fetchBandInstruments`, `resolveChartForInstrument`, and `matchInstrumentForSong`.
* **Modular Components (`js/components/*.js`):**
  * `chart-viewer.js` (`TooginChartViewer.create`): Picture-first default, Picture/Text toggle, borderless `.scan-rot-stage` + `.scan-rot-img-wrap` with floating translucent edge rotate buttons (`.scan-rot-btn`, DB persist for Band/Admin), instrument fallback, and Standby/Swap rig cue banner.
  * `chart-modal.js` (`TooginChartModal.{ensure, open, close}`): Full-bleed modal (`max-h: 78vh` image viewport) wrapping `TooginChartViewer`.
  * `lyrics-prompter.js` (`TooginLyricsPrompter.{create, loadPrefs, VALID_COUNTS}`): 4/4 WebAudio click transport + synced LRC prompter with customizable visible lines (`1, 3, 5, 7, 9, 11`), Line-by-Line vs Word-by-Word highlighting (exact enhanced `<mm:ss.xx>` / `words[]` tags + character-weighted interpolation fallback), `[B]` backup vocals in `#eb74ab`, persisted in `localStorage["toogintv_lyrics_prefs_v4"]`.
  * `lyrics-modal.js` (`TooginLyricsModal.{ensure, open, close}`): Standalone synced Lyrics Prompter modal.
  * `auth-modal.js` (`TooginAuthModal`), `signup-modal.js` (`TooginSignupModal`).
  * `song-editor-modal.js` (`TooginSongEditorModal.{ensure, open, close}`): 3-slot Rhythm/Guitar, Lead Guitar, and Bass scan/text editor with borderless `.scan-rot-img-wrap` previews, verbatim Jamzone Key selector, and single-song metadata sync RPC trigger.
  * `lyrics-editor-modal.js` (`TooginLyricsEditorModal.{ensure, open, close}`): `toogin_lyrics` editor with LRCLIB search, `.lrc` upload, live parsed preview, offset, and BPM override.
  * `stage-hud-engine.js` (`TooginStageHud.{boot, WIDGETS, VALID_LYRIC_LINES, presetLayout, normalizeLayout}`): Drives `karaoke/obs-stage-4n8v2x6k.html`. Locked Drawer IDs: `selInstDrawer`, `selSourceDrawer`, `selLyricsLinesDrawer`, `btnHlLineDrawer`, `btnHlWordDrawer`, `btnChartPicDrawer`, `btnChartTxtDrawer`, `chkHideTransportDrawer`, `chkTransparent`, `gridMinimap`, `widgetCoordList`, `btnCopyUrl`, `btnResetInst`. Query params: `?source=live|trial&inst=...&mode=picture|text&lines=1..11&hl=line|word&topBg=transparent|void&transport=0|1&preset=...&lyrics=&meta=&chart=&cue=&queue=`.
* **Page Wiring Status (100% Complete):** `hub.html`, `instruments.html`, `obs-stage-4n8v2x6k.html`, `tuesday.html`, `queue.html`, `karaoke.html`, `crew.html`, and `admin.html` are all wired to the v4.2.2 modular component architecture.
