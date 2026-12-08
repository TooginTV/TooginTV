<!-- ========================================================================
STATEBLOCK HEADER
Project: toogin-show-client
File: CONTRACTS.md
Version: 0.1.2
Role: Locked Tauri v2 thin-shell Showtime client architecture (1080p default
  1920x1080 stage windows), zero-lockstep sealed bundle staging & STANDBY-only
  pointer commit, SHA-256 + Zip-Slip + symlink verification, .env.bundle
  runtime unloader, percent-decoded dunce-jailed loopback HTTP server,
  wss:// TLS support, multi-window HUD isolation, and Windows icon generation.
Interactions:
  - Consumes toogin-show-controller v0.4.3+ (:8787) on Asgard over venue LAN:
    GET /api/health, GET /api/app/manifest, GET /api/app/bundle.zip, WS /ws.
  - Serves unpacked TooginTV + Show Controller overlay bundles to local
    WebView windows (12x12 Stage HUD, Jamzone monitor, /sync prep console).
  - Never duplicates TooginTV frontend source files or accesses Postgres/ADB.
Dependencies: Rust 1.78+, Tauri v2, Tokio 1, Axum 0.7, reqwest (rustls-tls),
  tokio-tungstenite (rustls-tls-webpki-roots), percent-encoding 2, zip 2,
  sha2, dunce, Python 3.9+ stdlib (icon generation), WebView2 / WebKitGTK.
Layout: projects/toogin-show-client/CONTRACTS.md
======================================================================== -->
# `toogin-show-client` — Locked Tauri v2 Thin-Shell Contracts (v0.1.2 — 1080p Audited)

> **Purpose:** Authoritative plaintext contract for the permanent native Tauri v2 thin-shell client that pairs with `toogin-show-controller` v0.4.3+ on Asgard (`:8787`). Website HTML/CSS/JS, 12x12 Stage HUD layouts, and Jamzone widget updates flow exclusively through sealed server bundles—never requiring client recompilation.

---

## 1. Host Targets, 1080p Window Default & Policy Boundaries

* **Off-Drive Build Workspace:** `C:\Users\rem\master_control_core\projects\toogin-show-client\` (`project_name: "master_control_core"`, inside the 6-root `mcc-agent` jail, never Google Drive-synced).
* **Default Resolution (1080p):** All primary and secondary Stage HUD windows (`hud-primary`, `hud-secondary`, `sync-console`) initialize at **`1920x1080`** (`minWidth: 1280`, `minHeight: 720`, void black `#000000` background) to match OBS 1920x1080 scenes and 1080p stage monitors.
* **Windows Resource Icons:** `scripts/generate_icons.py` (Python stdlib only) generates `src-tauri/icons/{32x32.png, 128x128.png, icon.ico}` before `cargo build` / `cargo tauri build` so Windows `winres` and MSI/NSIS packaging succeed offline.
* **Timezone & Terminology:** Permanent `America/Edmonton` (`MDT`). Always use **"Tech Trial"** / **"Tech Trial Sandbox"** in all UI copy, titles, comments, and docs.
* **Zero-Delete Policy:** Never destructively delete cached bundles, configs, or logs. Rotate replaced pointers or folders with `.backup_<unix_ts>` suffixes.
* **Windows Reserved DOS Name Guard:** Reject any ZIP entry or path segment whose case-insensitive stem matches `CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, or `LPT1`–`LPT9`.

---

## 2. Zero-Lockstep Sealed Bundle Staging & STANDBY-Only Commit

* **Endpoints Consumed (`:8787`):** `GET /api/health`, `GET /api/app/manifest`, `GET /api/app/bundle.zip`, and `WS /ws` (`ws://` and `wss://` via `rustls-tls-webpki-roots`).
* **Two-Phase Activation (CRITICAL):**
  1. `stage_if_needed()` downloads `/api/app/bundle.zip`, verifies streaming SHA-256, rejects Zip-Slip/symlinks/zip-bombs, and unpacks atomically into `toogin-bundle/<sha256_12>/` without touching `active.txt`.
  2. `commit_active_pointer()` writes `active.txt` atomically (with Windows rename retry backoff inside `spawn_blocking`) **only** when `transport.mode === "STANDBY"`.
* **30 Hz WS Storm Guard:** `spawn_ws_watcher` inspects `active_bundle`, `pending_bundle`, and a 15-second per-version failure cooldown before spawning `trigger_bundle_sync`, and matches `Message::Text` frames explicitly.

---

## 3. Canonical Loopback Paths & Runtime `.env.bundle` Unloader

* **Loopback HTTP (`127.0.0.1:0`):** OS-assigned ephemeral port on localhost ONLY, strict `Host` header check (`127.0.0.1:<port>` or `localhost:<port>`), percent-decoded path validation (blocking `%2e%2e` traversal while allowing `%20` spaces), and `dunce`-jailed path canonicalization.
* **Canonical Route Preservation:** WebViews navigate directly to `/karaoke/obs-stage-4n8v2x6k.html` (and `/karaoke/sync.html`) so relative sibling links resolve cleanly; `/`, `/hud`, and `/sync` return `302 Found` redirects to those canonical paths.
* **Single Authoritative Env Source:** `/js/env.local.js` (`Cache-Control: no-store`) serves the live allowlisted `window.__TOOGIN_ENV__ = Object.freeze({...})` for all windows—never baking stale `initialization_script` values into spawned windows.

---

## 4. Pass-2 Security & Runtime Invariants

1. **Zip-Slip, Symlink & Zip-Bomb Limits:** `ZipFile::enclosed_name()` + UNIX symlink mode rejection (`0o120000`) + Windows DOS guard; max `2,000` files, `250 MB` total uncompressed, `50 MB` single file.
2. **SHA-256 Before Swap:** Abort and quarantine `.bad_<ts>` on any digest mismatch.
3. **Single-Flight Update Lock:** `AtomicBool` with RAII `Drop` guard prevents concurrent unpack corruption.
4. **Windows File-Lock Resilience:** All atomic renames use 5-attempt exponential backoff inside `tokio::task::spawn_blocking`.
5. **UTF-8 Safe Truncation & Graceful Teardown:** `.chars().take(N).collect()` everywhere; `tokio::sync::watch` cleanly stops loopback Axum and WS watcher on `hud-primary` exit.
