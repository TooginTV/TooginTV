/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/main.js
Version: 4.3.1
Role: Root website interactive controller managing Void dark-mode default theme
      toggling, media tab switching, Twitch live embed with clean VOD-mode
      offline re-mount (works on production + Vercel preview domains), TikTok
      creator embed hydration (@toogintvofficial), and broadcast countdown.
Interactions:
  - Loaded on root pages (`index.html`, `schedule.html`, `community.html`)
    after `js/config.js`.
  - Calls `/api/get-next-broadcast` and `/api/get-twitch-vod`.
Dependencies: `js/config.js` (`window.TOOGIN_CONFIG`), optional Twitch Embed SDK.
Layout: js/main.js
================================================================================
*/

(function (global) {
    "use strict";

    const CFG = global.TOOGIN_CONFIG || {
        TWITCH_CHANNEL: "toogintv",
        TWITCH_PARENT_DOMAINS: ["toogintv.com", "www.toogintv.com"],
        FALLBACK_VOD_ID: "",
        BROADCAST_TZ: "America/Edmonton",
        THEME_STORAGE_KEY: "toogintv-theme-v4",
        DEFAULT_THEME: "light"
    };

    function initThemeToggle() {
        const stored = (() => {
            try { return localStorage.getItem(CFG.THEME_STORAGE_KEY); }
            catch (_) { return null; }
        })();
        const mode = stored || CFG.DEFAULT_THEME || "light";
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

    function hydrateTikTokEmbed() {
        const panel = document.getElementById("tab-tiktok");
        if (!panel) return;
        // If TikTok already mounted an iframe inside the blockquote, leave it alone
        if (panel.querySelector("blockquote.tiktok-embed iframe")) return;

        // Remove any prior script tag and inject a fresh cache-busted embed.js
        // now that #tab-tiktok is visible (display: block)
        document.querySelectorAll('script[src*="tiktok.com/embed.js"]').forEach(s => s.remove());
        const script = document.createElement("script");
        script.src = `https://www.tiktok.com/embed.js?t=${Date.now()}`;
        script.async = true;
        document.body.appendChild(script);
    }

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

        if (tabName === "tiktok") {
            setTimeout(hydrateTikTokEmbed, 80);
        }
    }

    function getTwitchParents() {
        const host = (global.location && global.location.hostname) || "";
        const set = new Set();
        if (host) set.add(host);
        for (const d of (CFG.TWITCH_PARENT_DOMAINS || [])) {
            if (d && d !== "localhost" && d !== "127.0.0.1") set.add(d);
        }
        return Array.from(set);
    }

    async function fetchLatestVodId() {
        try {
            const res = await fetch("/api/get-twitch-vod");
            if (res.ok) {
                const data = await res.json();
                if (data && data.videoId) return String(data.videoId);
            }
        } catch (_) {}
        return CFG.FALLBACK_VOD_ID || "";
    }

    function mountVodPlayer(mount, vodId, parents, targetHeight) {
        mount.innerHTML = "";
        new global.Twitch.Embed("twitch-embed", {
            width: "100%",
            height: targetHeight,
            video: String(vodId),
            layout: "video",
            parent: parents,
            autoplay: false,
            muted: false,
            theme: "dark"
        });
    }

    function initTwitchEmbed() {
        const mount = document.getElementById("twitch-embed");
        if (!mount) return;

        if (typeof global.Twitch === "undefined" || !global.Twitch.Embed) {
            mount.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:0.75rem;padding:1.5rem;text-align:center;">
                <div style="font-weight:800;color:var(--primary-cyan);">Twitch Player Unavailable</div>
                <a href="https://www.twitch.tv/${encodeURIComponent(CFG.TWITCH_CHANNEL || "toogintv")}" target="_blank" rel="noopener noreferrer" class="btn-pink">Watch on Twitch ↗</a>
            </div>`;
            return;
        }

        const parents = getTwitchParents();
        const targetHeight = global.innerWidth >= 768 ? 560 : 380;
        const embed = new global.Twitch.Embed("twitch-embed", {
            width: "100%",
            height: targetHeight,
            channel: CFG.TWITCH_CHANNEL || "toogintv",
            layout: global.innerWidth >= 900 ? "video-with-chat" : "video",
            parent: parents,
            autoplay: true,
            muted: true,
            theme: "dark"
        });

        let vodSwitched = false;
        const switchToLatestVod = async () => {
            if (vodSwitched) return;
            vodSwitched = true;
            const vodId = await fetchLatestVodId();
            if (!vodId) return;
            // Re-mount cleanly in video-only layout (Twitch docs: video-with-chat is live-only)
            try {
                mountVodPlayer(mount, vodId, parents, targetHeight);
            } catch (_) {}
        };

        embed.addEventListener(global.Twitch.Embed.VIDEO_READY, () => {
            try {
                const player = embed.getPlayer();
                player.addEventListener(global.Twitch.Player.OFFLINE, switchToLatestVod);
            } catch (_) {}
        });
    }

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
        if (CFG.EVENT_START_ISO) {
            const featured = new Date(CFG.EVENT_START_ISO);
            if (!Number.isNaN(featured.getTime()) && featured.getTime() > Date.now()) {
                targetDate = featured;
                targetTitle = CFG.EVENT_TITLE || "Full Band Karaoke at Rendezvous Pub 49";
            }
        }
        let useOverride = false;
        if (CFG.OVERRIDE_BROADCAST_ISO) {
            const overrideDate = new Date(CFG.OVERRIDE_BROADCAST_ISO);
            const overrideExpires = CFG.OVERRIDE_BROADCAST_EXPIRES_ISO
                ? new Date(CFG.OVERRIDE_BROADCAST_EXPIRES_ISO).getTime()
                : overrideDate.getTime() + 3 * 3600000;
            if (!Number.isNaN(overrideDate.getTime()) && Date.now() < overrideExpires) {
                targetDate = overrideDate;
                targetTitle = CFG.OVERRIDE_BROADCAST_TITLE || targetTitle;
                useOverride = true;
            }
        }
        if (!useOverride) {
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
        }

        const titleEl = document.getElementById("eventTitleDisplay");
        const timeEl = document.getElementById("localTimeDisplay");
        if (titleEl) titleEl.textContent = targetTitle;
        const formattedTarget = targetDate.toLocaleString([], {
            weekday: "short",
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
            timeZoneName: "short"
        });
        document.querySelectorAll("[data-toogin-event-date]").forEach((el) => {
            el.textContent = formattedTarget;
        });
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
                cdRoot.innerHTML = `<div class="live-banner brand-font">WE ARE LIVE!</div>`;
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
