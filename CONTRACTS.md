# TooginTV (`toogintv.com`) — Locked Interface & Architecture Contracts (v4.1.1)

> **Purpose:** Single plaintext source of truth for exact database columns, RPC parameters, shared JS exports, DOM `CustomEvent` names, CSS tokens, URL query parameters, and Vercel environment variables. Read this file FIRST on Turn 1 of any follow-up chat—no bundle decoding required.

---

## 1. Platform & Environment Variables (Zero `.env` Files)

Serverless APIs read exclusively from Vercel project environment variables:

| Endpoint | HTTP Methods | Required Vercel Env Vars | Cache-Control |
|---|---|---|---|
| `api/get-next-broadcast.js` | `GET`, `HEAD` | `GOOGLE_CALENDAR_API_KEY`, `GOOGLE_CALENDAR_ID` | `s-maxage=300, stale-while-revalidate=600` |
| `api/get-twitch-vod.js` | `GET`, `HEAD` | `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `TWITCH_BROADCASTER_ID` | `s-maxage=300, stale-while-revalidate=600` |

* **Client-Side Config (`js/config.js`):** Strictly publishable Supabase URL + anon key (`sb_publishable_...`). **NEVER** include `service_role` keys or `.env` files in client code.
* **Timezone:** Permanent Edmonton Mountain Daylight Time (`America/Edmonton`, label `MDT`).
* **Auth Providers:** Google OAuth + Email/Password ONLY (**Facebook SSO permanently removed**).

---

## 2. Database Schema, Constraints & RPCs (Supabase PostgreSQL)

Migration order: `sql/01` -> `sql/02` -> `sql/03` -> `sql/04` -> `sql/05`.

### Tables & Key Columns

| Table | Key v4.1.0 Columns & Constraints | Primary Consumers |
|---|---|---|
| `public.toogin_jams` | `id`, `song_name`, `artist`, `album`, `original_key`, `toogin_preferred_key`, `tuning_offset`, `bpm NUMERIC(6,2) CHECK (30..300)`, `duration_display`, `spotify_uri`, `is_charted`, `is_in_jamzone`, `jamzone_has_lyrics`, `has_toogin_played`, `is_ryans_version`, `guitar_chart_text`, `bass_chart_text`, `guitar_chart_url`, `bass_chart_url`, `guitar_chart_rotation SMALLINT CHECK IN (0,90,180,270)`, `bass_chart_rotation SMALLINT CHECK IN (0,90,180,270)` | `admin.html`, `tuning.html`, `crew.html`, `tuesday.html` |
| `public.toogin_voting_pool` | `song_id` (unique), `song_name`, `artist`, `original_key`, `toogin_preferred_key`, `tuning_offset`, `bpm NUMERIC(6,2)`, `is_ryans_version`, `jamzone_has_lyrics` | `voting.html`, `admin.html`, `tuning.html` |
| `public.toogin_veto_votes` | `id`, `song_id`, `user_id` | `voting.html`, `admin.html` |
| `public.toogin_active_karaoke` | `song_id` (unique), `song_name`, `artist`, `original_key`, `toogin_preferred_key`, `tuning_offset`, `bpm NUMERIC(6,2)`, `is_ryans_version`, `jamzone_has_lyrics`, `spotify_uri`, chart text/url/rotation columns | `karaoke.html`, `queue.html`, `hud.html`, `voting.html`, `tuning.html` |
| `public.toogin_karaoke_queue` | `id`, `song_id`, `song_name`, `artist`, `performer_name` (or legacy `singer_name`), `user_id`, `status` (`queued` / `on_stage` / `completed` / `skipped`), `queue_position`, `created_at` | `karaoke.html`, `queue.html`, `hud.html`, `karaoke/index.html` |
| `public.toogin_tuesday_queue` | `id`, `song_id`, `song_name`, `artist`, `original_key`, `toogin_preferred_key`, `tuning_offset`, `bpm NUMERIC(6,2)`, `guitar_chart_text`, `bass_chart_text`, `guitar_chart_url`, `bass_chart_url`, `guitar_chart_rotation`, `bass_chart_rotation`, `requested_by`, `notes`, `status` (`queued` / `prepping` / `on_stage` / `completed` / `skipped`), `queue_position`, `prep_started_at`, `stage_started_at`, `completed_at`, `prep_duration_sec` (trigger-computed) | `tuesday.html`, `tuesday-hud.html`, `admin.html`, `crew.html` |
| `public.toogin_lyrics` | `id`, `song_id`, `variant_label` (`default`), `raw_lrc`, `parsed_lines JSONB`, `offset_ms INTEGER`, `bpm_override NUMERIC(6,2) CHECK (30..300)`, `source CHECK IN ('lrclib','whisper_lrc','manual')`, `updated_at` | `admin.html`, `tuesday.html`, `queue.html` |
| `public.toogin_profiles` | `id`, `performer_name`, `is_admin BOOLEAN`, `is_band_member BOOLEAN`, `ui_preferences JSONB` | All authenticated `/karaoke/*.html` pages |

### Functions, Triggers & RLS Rules

* **Role Helpers (`SECURITY DEFINER`):** `is_toogin_admin()`, `is_toogin_band_or_admin()`
* **Privilege Guard Trigger:** `trg_protect_profile_roles` on `toogin_profiles` (blocks self-escalation on `INSERT` and `UPDATE`).
* **Metadata Sync RPC:** `sync_song_metadata_to_all_tables(p_song_id BIGINT DEFAULT NULL)` -> returns JSON with `voting_updated`, `active_updated`, `tuesday_updated`. Also fires automatically via `trg_propagate_jams_update` on `toogin_jams` updates.
* **OBS Open Reads:** `SELECT` is open on `toogin_karaoke_queue`, `toogin_tuesday_queue`, `toogin_active_karaoke`, and `toogin_lyrics` so unauthenticated OBS Browser Sources (`hud.html`, `tuesday-hud.html`) work seamlessly.
* **Realtime Publication:** All live queue, active catalog, voting, and lyrics tables enrolled in `supabase_realtime`.

---

## 3. Shared Client-Side JS Contracts

### `window.TOOGIN_CONFIG` & Helpers (`js/config.js`)
* Exports: `window.TOOGIN_CONFIG`, `window.getTooginSupabase()`, `window.applyTooginTheme(defaultMode)`, `window.toggleTooginTheme()`.
* Keys: `VERSION` (`"4.1.1"`), `SITE_URL`, `LOGO_URL`, `LOGO_FALLBACK_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `TWITCH_CHANNEL` (`"toogintv"`), `TWITCH_PARENT_DOMAINS`, `FALLBACK_VOD_ID`, `BROADCAST_TZ` (`"America/Edmonton"`), `BROADCAST_TZ_LABEL` (`"MDT"`), `DEFAULT_THEME` (`"dark"`), `THEME_STORAGE_KEY` (`"toogintv-theme"`), `EVENT_TITLE`, `EVENT_DATE_LABEL`, `EVENT_VENUE`.

### `window.TooginMusic` (`js/toogin-music.js`)
* **Constants:** `VERSION` (`"4.1.1"`), `CANONICAL_GUITAR_TUNINGS` (`["E Standard", "Drop D Standard", "E Half Step", "Drop D Half Step", "Drop B"]`), `ALL_DROP_TUNINGS`.
* **Security & Parsing:** `escapeHtml(str)`, `sanitizeChartUrl(url)`, `parseLrc(rawLrc)`.
* **Music Theory (Sharp-Only `#` Default):** `parseMusicalRoot(token)`, `formatKey(key, mode)`, `transposeChordToken(token, semitones, mode)`, `transposeBracketedLine(line, semitones, mode)`, `resolveTuningInfo(tuningName)`, `getOriginalToTuningDelta(originalKey, tuningName)` -> `{ semitones, label, originalFormatted, guitarKeyFormatted, tuningLabel }`, `formatTuningBadge(originalKey, tuningName)`, `renderChartHtml(rawText, semitoneDelta)`.
* **Audio & Realtime:** `createClickEngine({ bpm, countIn, fullClick, onCountInBeat, onSongStart, onSongBeat })`, `subscribeDualRealtime(sb, channelPrefix, tables, onChange, pollMs)`.
* **UI Preferences & Gear Dock:**
  * Storage key: `localStorage["toogintv_ui_prefs_v4"]` & `toogin_profiles.ui_preferences`.
  * Exact `_prefs` shape: `{ tuningDisplayMode: "sharps_only" | "sharps_flats" | "dropdown_style", columns: { [pageId]: { order: string[], hidden: string[] } } }`.
  * Methods: `getPrefs()`, `setTuningDisplayMode(mode)`, `getPageColumnState(pageId, defaultCols)`, `setPageColumnState(pageId, order, hidden)`, `injectTopRightControls({ pageId, columns })`, `hydrateFromProfile(sb, user, profile)`, `updateAdminHubVisibility(isAdmin)`, `openGearModal()`, `closeGearModal()`.
  * **Exact CustomEvent Name (CRITICAL):** `"toogin:prefs-changed"` (with colon `:`, `detail: { prefs }`).

### `js/main.js` (Root Pages)
* `window.switchTab(tabName, triggerBtn)` — explicit button parameter (no implicit global `event`).
* Auto-initializes Void dark mode (`#themeToggle`), Twitch embed with `/api/get-twitch-vod` offline fallback (`#twitch-embed`), and Google Calendar countdown (`#countdown`, `#eventTitleDisplay`, `#localTimeDisplay`).

---

## 4. UI Design Tokens & OBS HUD Query Contracts

### CSS Custom Properties (`css/styles.css`)
* Brand accents: `--primary-cyan: #4ce0e4`, `--primary-pink: #eb74ab`, `--pink-hover: #d15d92`, `--amber-crt: #ffb000`.
* Void dark mode (`body.dark-mode`): `--bg-color: #0b0b0d`, `--card-bg: #141417`, `--subcard-bg: #0f0f12`, `--input-bg: #101014`, `--text-color: #f4f4f5`.
* Structural body classes: `body.dark-mode`, `body.gate-locked`, `body.hud-transparent`.

### OBS HUD Query Params
* `karaoke/hud.html`: `?mode=lower|corner|stage`, `?showNext=0..6` (default `4`), `?bg=dark`, `?showCta=0|1`.
* `karaoke/tuesday-hud.html`: `?mode=lower|corner|stage`, `?showNext=0..6` (default `3`), `?bg=dark`.

---

## 5. v4.1.1 Contract Patch Log (Applied)

All three v4.1.0 cross-file contract mismatches verified and patched in `toogintv.com_v4.1.1_patch_bundle.txt`:
1. **`CustomEvent` Alignment (7 pages):** Standardized all listeners in `admin.html`, `crew.html`, `karaoke.html`, `queue.html`, `tuesday.html`, `tuning.html`, and `voting.html` to `"toogin:prefs-changed"` (matching `js/toogin-music.js`).
2. **`getOriginalToTuningDelta()` Return Object Fix (3 pages):** Fixed `admin.html`, `tuning.html`, and `crew.html` to pass `info.semitones` (number) to `TM.transposeChordToken(...)` instead of the full return object.
3. **Band Profile Preference Sync (`js/toogin-music.js` + `karaoke/crew.html`):** Exported `setTuningDisplayMode(mode)` on `TooginMusic` and aligned `crew.html`'s profile card directly with `_prefs.tuningDisplayMode` (`"sharps_only" | "sharps_flats" | "dropdown_style"`).
