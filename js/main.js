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

(function (global) {
    "use strict";

    const CFG = global.TOOGIN_CONFIG || {
        TWITCH_CHANNEL: "toogintv",
        TWITCH_PARENT_DOMAINS: ["toogintv.com", "www.toogintv.com", "localhost"],
        FALLBACK_VOD_ID: "",
        BROADCAST_TZ: "America/Edmonton",
        THEME_STORAGE_KEY: "toogintv-theme",
        DEFAULT_THEME: "dark"
    };

    // 1. Theme Initialization (Void Dark Mode Default unless explicitly set to light)
    function initThemeToggle() {
        const stored = (() => {
            try { return localStorage.getItem(CFG.THEME_STORAGE_KEY); }
            catch (_) { return null; }
        })();
        const mode = stored || CFG.DEFAULT_THEME || "dark";
        document.body.classList.toggle("dark-mode", mode === "dark");

        const btn = document.getElementById("themeToggle");
        if (btn) {
            const syncLabel = () => {
                const dark = document.body.classList.contains("dark-mode");
                btn.setAttribute("aria-pressed", String(dark));
                if (btn.dataset.autoLabel !== "false") {
                    btn.textContent = dark ? "☀️ Light Mode" : "🌙 Dark Mode";
                }
            };
            syncLabel();
            btn.addEventListener("click", () => {
                document.body.classList.toggle("dark-mode");
                const next = document.body.classList.contains("dark-mode") ? "dark" : "light";
                try { localStorage.setItem(CFG.THEME_STORAGE_KEY, next); } catch (_) {}
                syncLabel();
            });
        }
    }

    // 2. Media Tab Switcher (explicit triggerBtn — zero implicit global `event`)
    function switchTab(tabName, triggerBtn) {
        document.querySelectorAll(".tab-btn").forEach(btn => {
            btn.classList.remove("active");
            btn.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".tab-content").forEach(content => {
            content.classList.remove("active");
        });

        const activeBtn = triggerBtn || document.querySelector(`.tab-btn[data-tab="${tabName}"]`);
        if (activeBtn) {
            activeBtn.classList.add("active");
            activeBtn.setAttribute("aria-selected", "true");
        }
        const panel = document.getElementById(`tab-${tabName}`);
        if (panel) panel.classList.add("active");

        if (tabName === "tiktok" && !document.querySelector('script[src*="tiktok.com/embed.js"]')) {
            const script = document.createElement("script");
            script.src = "https://www.tiktok.com/embed.js";
            script.async = true;
            document.body.appendChild(script);
        }
    }

    // 3. Twitch Embed with Graceful Offline Thursday VOD Fallback
    function initTwitchEmbed() {
        const mount = document.getElementById("twitch-embed");
        if (!mount || typeof global.Twitch === "undefined" || !global.Twitch.Embed) return;

        const embed = new global.Twitch.Embed("twitch-embed", {
            width: "100%",
            height: "100%",
            channel: CFG.TWITCH_CHANNEL || "toogintv",
            layout: global.innerWidth >= 900 ? "video-with-chat" : "video",
            parent: CFG.TWITCH_PARENT_DOMAINS,
            autoplay: true,
            muted: false,
            theme: "dark"
        });

        let vodFallbackAttempted = false;
        embed.addEventListener(global.Twitch.Embed.VIDEO_READY, () => {
            const player = embed.getPlayer();
            player.addEventListener(global.Twitch.Player.OFFLINE, async () => {
                if (vodFallbackAttempted) return;
                vodFallbackAttempted = true;
                try {
                    const res = await fetch("/api/get-twitch-vod");
                    if (res.ok) {
                        const data = await res.json();
                        if (data && data.videoId) {
                            player.setVideo(data.videoId);
                            return;
                        }
                    }
                } catch (_) {}
                if (CFG.FALLBACK_VOD_ID) {
                    player.setVideo(CFG.FALLBACK_VOD_ID);
                }
            });
        });
    }

    // 4. Leak-Free Broadcast Countdown (Toogin Thursday 8:00 PM Edmonton fallback)
    function getNextThursdayFallback() {
        const now = new Date();
        const startHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours());
        const fmt = new Intl.DateTimeFormat("en-US", {
            timeZone: CFG.BROADCAST_TZ || "America/Edmonton",
            weekday: "short",
            hour: "numeric",
            hour12: true
        });
        for (let i = 1; i <= 14 * 24; i++) {
            const probe = new Date(startHour.getTime() + i * 3600000);
            const parts = fmt.formatToParts(probe);
            const wd = parts.find(p => p.type === "weekday")?.value;
            const hr = parts.find(p => p.type === "hour")?.value;
            const dp = (parts.find(p => p.type === "dayPeriod" || p.type === "ampm")?.value || "").toUpperCase();
            if (wd === "Thu" && ((hr === "8" && dp.includes("PM")) || hr === "20") && probe > now) {
                return probe;
            }
        }
        return new Date(now.getTime() + 86400000);
    }

    async function initCountdown() {
        const cdRoot = document.getElementById("countdown");
        if (!cdRoot) return;

        let targetDate = getNextThursdayFallback();
        let targetTitle = "Toogin Thursday Jam";
        try {
            const res = await fetch("/api/get-next-broadcast");
            if (res.ok) {
                const data = await res.json();
                if (data && data.startTime) {
                    const parsed = new Date(data.startTime);
                    if (!Number.isNaN(parsed.getTime())) {
                        targetDate = parsed;
                        if (data.title) targetTitle = data.title;
                    }
                }
            }
        } catch (_) {}

        const titleEl = document.getElementById("eventTitleDisplay");
        const timeEl = document.getElementById("localTimeDisplay");
        if (titleEl) titleEl.textContent = targetTitle;
        if (timeEl) {
            timeEl.textContent = targetDate.toLocaleString([], {
                weekday: "short",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
                timeZoneName: "short"
            });
        }

        let timerId = null;
        const dEl = document.getElementById("days");
        const hEl = document.getElementById("hours");
        const mEl = document.getElementById("mins");
        const sEl = document.getElementById("secs");

        function tick() {
            const dist = targetDate.getTime() - Date.now();
            if (dist <= 0) {
                if (timerId) {
                    clearInterval(timerId);
                    timerId = null;
                }
                cdRoot.innerHTML =
                    `<div class="live-banner brand-font">WE ARE LIVE!</div>`;
                return;
            }
            if (dEl) dEl.textContent = String(Math.floor(dist / 86400000)).padStart(2, "0");
            if (hEl) hEl.textContent = String(Math.floor((dist % 86400000) / 3600000)).padStart(2, "0");
            if (mEl) mEl.textContent = String(Math.floor((dist % 3600000) / 60000)).padStart(2, "0");
            if (sEl) sEl.textContent = String(Math.floor((dist % 60000) / 1000)).padStart(2, "0");
        }

        timerId = setInterval(tick, 1000);
        tick();
        global.addEventListener("beforeunload", () => {
            if (timerId) clearInterval(timerId);
        });
    }

    global.switchTab = switchTab;

    document.addEventListener("DOMContentLoaded", () => {
        initThemeToggle();
        initTwitchEmbed();
        initCountdown();
    });
})(window);
