/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/config.js
Version: 4.3.1
Role: Shared public client-side configuration and singleton Supabase client
  factory for root website pages and all `/karaoke/*.html` applications.
Interactions:
  - Loaded before `js/main.js` on root pages and before page scripts on
    `/karaoke/*.html` pages.
  - Exposes `window.TOOGIN_CONFIG`, `window.getTooginSupabase()`,
    `window.applyTooginTheme()`, and `window.toggleTooginTheme()`.
  - Contains strictly public/publishable client settings (zero secrets or
    service_role keys; server credentials live in Vercel environment variables).
Dependencies: Optional `@supabase/supabase-js` v2 loaded on karaoke pages.
Layout: js/config.js
================================================================================
*/

(function (global) {
  "use strict";

  const host = (global.location && global.location.hostname) || "www.toogintv.com";
  const baseParents = ["toogintv.com", "www.toogintv.com", "localhost", "127.0.0.1"];
  if (host && !baseParents.includes(host)) {
    baseParents.push(host);
  }

  const ENV = (global.__TOOGIN_ENV__ && typeof global.__TOOGIN_ENV__ === "object")
    ? global.__TOOGIN_ENV__
    : {};

  const TOOGIN_CONFIG = Object.freeze({
    VERSION: "4.3.1",
    SITE_URL: ENV.SITE_URL || "https://www.toogintv.com",
    LOGO_URL: "/tooginlogo.png",
    LOGO_FALLBACK_URL: "https://www.toogintv.com/tooginlogo.png",
    SUPABASE_URL: ENV.SUPABASE_URL || "https://zupquximivdtynvpynlo.supabase.co",
    SUPABASE_ANON_KEY: ENV.SUPABASE_ANON_KEY || "sb_publishable_ONCBPoG7aOOlejiaayIEDg_r6QiRP8F",
    SHOW_CTRL_BASE_URL: ENV.SHOW_CTRL_BASE_URL || "",
    OFFLINE_MODE: Boolean(ENV.OFFLINE_MODE),
    TWITCH_CHANNEL: "toogintv",
    TWITCH_PARENT_DOMAINS: baseParents,
    FALLBACK_VOD_ID: "",
    BROADCAST_TZ: "America/Edmonton",
    BROADCAST_TZ_LABEL: "MDT",
    DEFAULT_THEME: "light",
    THEME_STORAGE_KEY: "toogintv-theme-v4",
    EVENT_TITLE: "TooginTV Full Band Karaoke at Rendezvous Pub 49",
    EVENT_DATE_LABEL: "See Live Schedule & Countdown",
    EVENT_TIME_LABEL: "7:00 PM – 10:00 PM",
    EVENT_START_ISO: "",
    OVERRIDE_BROADCAST_TITLE: "Your Very Toogin Christmas",
    OVERRIDE_BROADCAST_ISO: "2026-12-24T21:00:00-06:00",
    OVERRIDE_BROADCAST_EXPIRES_ISO: "2026-12-25T00:00:00-06:00",
    EVENT_VENUE: "Rendezvous Pub 49 — 10108 149 St NW, Edmonton, AB"
  });

  let _cachedClient = null;

  function getTooginSupabase() {
    if (_cachedClient) return _cachedClient;
    if (!global.supabase || typeof global.supabase.createClient !== "function") {
      throw new Error("Supabase JS v2 SDK not loaded before getTooginSupabase().");
    }
    _cachedClient = global.supabase.createClient(
      TOOGIN_CONFIG.SUPABASE_URL,
      TOOGIN_CONFIG.SUPABASE_ANON_KEY
    );
    return _cachedClient;
  }

  function applyTooginTheme(defaultMode) {
    const stored = (() => {
      try { return localStorage.getItem(TOOGIN_CONFIG.THEME_STORAGE_KEY); }
      catch (_) { return null; }
    })();
    const mode = stored || defaultMode || TOOGIN_CONFIG.DEFAULT_THEME;
    document.body.classList.toggle("dark-mode", mode === "dark");
    return mode;
  }

  function toggleTooginTheme() {
    const isDark = document.body.classList.toggle("dark-mode");
    const mode = isDark ? "dark" : "light";
    try { localStorage.setItem(TOOGIN_CONFIG.THEME_STORAGE_KEY, mode); } catch (_) {}
    global.dispatchEvent(new CustomEvent("toogin:theme-changed", { detail: { mode } }));
    return mode;
  }

  global.TOOGIN_CONFIG = TOOGIN_CONFIG;
  global.getTooginSupabase = getTooginSupabase;
  global.applyTooginTheme = applyTooginTheme;
  global.toggleTooginTheme = toggleTooginTheme;
})(window);
