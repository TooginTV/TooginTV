<!-- ========================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: CONTRACTS.md
Version: 4.1.7
Role: Locked interface, schema, theme, key-visibility, and architecture
      contracts for the TooginTV web and Live-Band Karaoke suite.
Interactions:
  - Source of truth for root pages, /karaoke/*.html apps, js/config.js,
    js/main.js, js/toogin-music.js, css/styles.css, and sql/01..07 migrations.
======================================================================== -->
# TooginTV (`toogintv.com`) — Locked Interface & Architecture Contracts (v4.1.7)

> **Purpose:** Single plaintext source of truth for theme defaults, key & column visibility rules, database columns, queue ordering, shared JS exports, CSS tokens, access-control rules, OBS/Stage routes, and Vercel environment variables.

---

## 1. Platform, Theme & Terminology Rules (CRITICAL)

* **Zero `.env` Files:** Serverless APIs (`api/get-next-broadcast.js`, `api/get-twitch-vod.js`) read Vercel environment variables exclusively (`GOOGLE_CALENDAR_API_KEY`, `GOOGLE_CALENDAR_ID`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `TWITCH_BROADCASTER_ID`).
* **Zero Browser Service Keys:** `js/config.js` holds strictly publishable Supabase URL + anon key (`sb_publishable_...`). Auth providers: Google OAuth + Email/Password ONLY (Facebook SSO permanently removed).
* **Timezone:** Permanent Edmonton Mountain Daylight Time (`America/Edmonton`, label `MDT`).
* **Logo:** `/tooginlogo.png` (fallback `https://www.toogintv.com/tooginlogo.png`) across all root and karaoke pages.
* **Terminology:** NEVER use the word "rehearsal" anywhere in UI copy, titles, comments, or docs — always use **"Tech Trial"** / **"Tech Trial Sandbox"**.
* **Light Mode Default (v4.1.7):**
  * The entire site defaults to **Light Mode** (`DEFAULT_THEME = "light"` in `js/config.js` and `js/main.js`; no hardcoded `dark-mode` class on interactive page `<body>` tags).
  * Pages switch to **Dark Mode** only when explicitly selected by the user (root header `#themeToggle` button, `karaoke/index.html` `#themeToggle`, or the **Appearance Theme** button inside the universal Gear modal on `/karaoke/*.html`) or cached in `localStorage["toogintv-theme-v4"] === "dark"`.
  * **Exempt Transparent Overlays:** OBS Browser Sources and stage monitors (`obs-live-9k4m2x8v.html`, `obs-trial-7p3r6w2q.html`, `obs-stage-4n8v2x6k.html`, `hud.html`, `tuesday-hud.html`, `nowplaying.html`) remain dark/transparent for broadcast compositing.
  * **Visual System:** SVG `fractalNoise` TV static (`--noise-bg`) on `.card` and `.toogin-panel`; Toogin Cyan (`#4ce0e4`), Toogin Pink (`#eb74ab`), CRT Amber (`#ffb000`), with `body:not(.dark-mode)` contrast overrides in `css/styles.css`.

---

## 2. Key Display, Column Visibility & Future Guitar-Mapping Contract (v4.1.7)

* **Jamzone Key (`jamzone_chart_mapping_key`) — Primary Visible Key & Verbatim Rendering:**
  * `jamzone_chart_mapping_key` is the primary key column shown on `karaoke/karaoke.html` (including the **Sing This!** modal) and across backstage tables (`admin.html`, `tuning.html`, `voting.html`, `queue.html`, `tuesday.html`, `crew.html`).
  * **Role-Aware Label on `karaoke/karaoke.html`:** Displays simply as **"Key"** (`KEY ...`) for regular singer accounts and public guests, and as **"Jamzone Key"** (`JAMZONE ...`) for authenticated Band Members and Admins via `bandLabel`.
  * `TooginMusic.formatJamzoneKey(raw)` MUST render `jamzone_chart_mapping_key` **verbatim** — preserving the exact sharp (`#`) or flat (`b`) spelling entered (e.g. `Bb`, `Ebm`, `F#m`, `C#`), completely unaffected by `tuningDisplayMode` (`sharps_only`, `sharps_flats`, `dropdown_style`), so musicians have an exact visual verification check against Jamzone's UI.
* **Original Key (`original_key`) & Toogin Preferred Key (`toogin_preferred_key`) — Hidden by Default:**
  * Both `orig_key` / `orig` (**Original Key**) and `pref_key` / `pref` (**Toogin Pref Key**) — plus `expected` (**Expected (#)**) on `tuning.html` — carry `defaultHidden: true` and `bandOnly: true` across all table pages (`karaoke.html`, `admin.html`, `tuning.html`, `voting.html`, `queue.html`, `tuesday.html`, `crew.html`).
  * They are **hidden by default** on initial load and after **Reset Defaults**, and are **only shown if explicitly checked in the Gear (`⚙️`) modal**.
  * **Role Gate on Gear Reveal:** Currently, `bandOnly: true` columns are only selectable in the Gear modal for authenticated **Band Members or Admins** (`is_band_member === true || is_admin === true`); non-band guests cannot toggle them on yet (may be unlocked for general users at a later date).
  * **Tuning Badge Isolation:** `TM.formatTuningBadge(originalKey, tuningOffset)` omits any transposed key prefix when `originalKey` is empty (or when `orig_key` is hidden), preventing `original_key` from leaking into the **Guitar Tuning** column.
  * **Safe Inline Save (`karaoke/tuning.html`):** When `orig` or `pref` columns are hidden, `saveInlineRow()` falls back to the row's existing `original_key` / `toogin_preferred_key` in `ALL_JAMS` so saving BPM/Tuning never wipes hidden key fields.
* **Canonical 5 Guitar Tunings & Future Instrument-Cue Roadmap:**
  * The 5 canonical guitar tunings remain: `E Standard`, `Drop D Standard`, `E Half Step`, `Drop D Half Step`, and `Drop B`.
  * **Planned Extension:** Canonical guitar tunings will map to physical player guitars (e.g. per-player instrument inventory / `band_gear`) so stage decks and HUDs can automatically cue musicians when a guitar swap is required between queued songs.

---

## 3. Access-Control Matrix

* **Public (No Login Required):**
  * Root site: `index.html`, `schedule.html`, `community.html`, `guests.html`.
  * Karaoke: `karaoke/index.html` (Rendezvous Pub event info + map), `karaoke/karaoke.html` (Song List with `Jamzone Key`, `Guitar Tuning`, `BPM`, Spotify Universal Link, Surprise Me; `Tags`, `Original Key`, `Toogin Pref Key`, Ryan's Ver., Lyrics Ready, Voting Pool, and Band Hub hidden unless Band/Admin), `karaoke/queue.html` (clean zero-button Bar TV lineup with `#`, `Singer`, and `Song & Artist` only).
* **Band / Admin Gate-Locked (`body.gate-locked`, `is_band_member === true || is_admin === true`):**
  * `karaoke/hub.html`, `karaoke/voting.html`, `karaoke/tuesday.html`, `karaoke/tuning.html`, `karaoke/crew.html`.
* **Admin-Only (`is_admin === true`):**
  * `karaoke/admin.html` + private OBS HUD links (`obs-live-9k4m2x8v.html`, `obs-trial-7p3r6w2q.html`).
* **Private Read-Only Stage & OBS Routes (Unlinked on Public Pages):**
  * `karaoke/obs-stage-4n8v2x6k.html` (50/50 Stage Split View synced to `?source=live` or `?source=trial`), `karaoke/nowplaying.html` (Tuesday Tech Trial minimalist TV-static now-playing pill).

---

## 4. Database Schema, Queue Ordering & RPC Contracts

Migration order: `sql/01` -> `sql/02` -> `sql/03` -> `sql/04` -> `sql/05` -> `sql/06_jamzone_chart_mapping_key.sql` -> `sql/07_active_karaoke_spotify_uri.sql`.

* **Normalized Live Queue (`public.toogin_karaoke_queue`):**
  * Columns: `id uuid`, `song_id bigint` (FK -> `toogin_active_karaoke(song_id)`), `user_id uuid`, `performer_name text NOT NULL`, `requested_key_offset integer`, `status text`, `created_at timestamptz`, `jamzone_chart_mapping_key text NOT NULL DEFAULT ''`.
  * **Absent Columns (NEVER read/write directly on `toogin_karaoke_queue`):** `queue_position`, `song_name`, `artist`, `singer_name`. Always enrich from `toogin_active_karaoke` via `song_id`, treat `id` as a UUID string (`String(id)`), and order strictly by `.order("created_at", { ascending: true })`.
* **Active Karaoke Catalog (`public.toogin_active_karaoke`):**
  * Mirrors `jamzone_chart_mapping_key` (`sql/06`) and `spotify_uri` (`sql/07`) from `public.toogin_jams` via `sync_song_metadata_to_all_tables` / `trg_propagate_jams_update`.
* **Tuesday Tech Trial Queue (`public.toogin_tuesday_queue`):**
  * `id bigint` ordered strictly by `.order("id", { ascending: true })`; active track resolved by `status` (`on_stage` / `prepping` / `queued` / `completed` / `skipped`).
* **Timed Lyrics (`public.toogin_lyrics`):**
  * Keyed on `(song_id, variant_label)` with `raw_lrc`, `parsed_lines jsonb`, `offset_ms`, `bpm_override`, and `source`.

---

## 5. Shared Client JS Contracts

* **`js/config.js` (`window.TOOGIN_CONFIG`):**
  * `VERSION = "4.1.7"`, `DEFAULT_THEME = "light"`, `THEME_STORAGE_KEY = "toogintv-theme-v4"`, `LOGO_URL = "/tooginlogo.png"`, `BROADCAST_TZ = "America/Edmonton"`.
  * Exports: `window.TOOGIN_CONFIG`, `window.getTooginSupabase()`, `window.applyTooginTheme(defaultMode)`, `window.toggleTooginTheme()`.
  * Dispatches `window` CustomEvent `"toogin:theme-changed"` when toggled.
* **`js/toogin-music.js` (`window.TooginMusic`):**
  * `VERSION = "4.1.7"`, `STORAGE_KEY = "toogintv_ui_prefs_v4"`, `PREFS_SCHEMA_VER = 2`.
  * Supports `{ defaultHidden: true, bandOnly: true, bandLabel: "..." }` column definitions in `getPageColumnState()` and the Gear modal (`injectTopRightControls`, `renderGearModalBody`), plus an in-modal Light/Dark **Appearance Theme** toggle.
  * Exports: `CANONICAL_GUITAR_TUNINGS`, `JAMZONE_KEY_OPTIONS`, `ALL_DROP_TUNINGS`, `escapeHtml`, `sanitizeChartUrl`, `buildJamzoneKeyOptionsHtml`, `parseMusicalRoot`, `formatKey`, `formatJamzoneKey` (verbatim), `transposeChordToken`, `transposeBracketedLine`, `resolveTuningInfo`, `getOriginalToTuningDelta`, `formatTuningBadge`, `parseLrc`, `renderChartHtml`, `createClickEngine`, `subscribeDualRealtime`, `getPrefs`, `setTuningDisplayMode`, `getPageColumnState`, `setPageColumnState`, `isColumnVisible`, `injectTopRightControls`, `hydrateFromProfile`, `updateAdminHubVisibility`, `openGearModal`, `closeGearModal`.
  * Dispatches `window` CustomEvent `"toogin:prefs-changed"`.
* **`js/main.js`:**
  * Root site Light Mode default toggle, dynamic Twitch `parent` with offline `/api/get-twitch-vod` fallback, TikTok `@toogintvofficial` tab embed hydration, and `/api/get-next-broadcast` countdown.
