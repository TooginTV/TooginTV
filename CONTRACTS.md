# TooginTV (`toogintv.com`) — Locked Interface & Architecture Contracts (v4.1.2)

> **Purpose:** Single plaintext source of truth for exact database columns, RPC parameters, shared JS exports, DOM `CustomEvent` names, CSS tokens, access-control rules, and Vercel environment variables.

## 1. Terminology & Access-Control Rules (CRITICAL)

* **Forbidden Copy:** NEVER use the word "rehearsal" anywhere in UI copy or titles—use **"Tech Trial"** / **"Tuesday Sandbox"** instead.
* **Public Pages (No Login Required):**
  * Root site: `index.html` (2-column hero + Twitch & TikTok tabs only), `schedule.html`, `community.html` (`guests.html` temporarily disabled).
  * Karaoke: `karaoke/index.html` (Rendezvous Pub event + map, restored from `main`), `karaoke/karaoke.html` (Song List + Surprise Me; Ryan's Ver., Lyrics Ready, Voting, and Hub hidden unless Band/Admin), `karaoke/queue.html` (clean bar-screen `Up Next` lineup; stage controls/buttons hidden unless Band/Admin).
* **Band Member / Admin Gate-Locked Pages (`is_band_member === true || is_admin === true`):**
  * `karaoke/hub.html`, `karaoke/voting.html`, `karaoke/tuesday.html`, `karaoke/tuning.html`, `karaoke/crew.html`.
* **Admin-Only Pages & Private OBS Routes (`is_admin === true`):**
  * `karaoke/admin.html` (top-right `🛠️ Admin` button shown ONLY to `is_admin === true`; `🎸 Band Hub` links to `hub.html` for Band/Admin).
  * Private hard-to-guess OBS HUDs (linked only inside `admin.html` and the Admin-only section of `hub.html`): `karaoke/obs-live-9k4m2x8v.html` and `karaoke/obs-trial-7p3r6w2q.html`.

## 2. Shared Client Contracts

* `js/config.js`: `THEME_STORAGE_KEY = "toogintv-theme-v4"` (Void dark mode default), `VERSION = "4.1.2"`, zero secret keys, zero `.env` files, Facebook SSO permanently removed.
* `js/toogin-music.js`: `VERSION = "4.1.2"`, exports `setTuningDisplayMode(mode)`, `getOriginalToTuningDelta(orig, tuning)` -> `{ semitones, label, originalFormatted, guitarKeyFormatted, tuningLabel }`, dispatches `"toogin:prefs-changed"` (colon).
* `js/main.js`: Dynamic Twitch `parent` including `window.location.hostname`, `height: 480`, `muted: true`, `/api/get-twitch-vod` offline fallback, and fresh TikTok `embed.js` load on tab switch.
