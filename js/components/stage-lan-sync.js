/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/stage-lan-sync.js
Version: 1.0.0
Role: LAN / Offline WebSocket + REST client for TooginTV Stage HUD tablets and
      displays connecting to toogin-show-controller (http://<asgard-ip>:8787)
      over 5 GHz LAN.
      - Auto-discovers / connects to ws://<host>:8787/ws with reconnect backoff.
      - Feeds live transport snapshots (STANDBY, COUNT_IN, PLAYING, PAUSED,
        song_id, position_ms, bpm, count_in_beats, next_song_*) into
        TooginLyricsPrompter / Stage HUD listeners and hydrates song details +
        local chart/stem URLs from /api/songs/:id when offline or on LAN.
      - Exposes window.TooginStageLanSync.{connect, disconnect, getState,
        sendCommand, apiPost, setServerUrl}.
Interactions:
  - Optional companion to js/components/stage-hud-engine.js on
    karaoke/obs-stage-4n8v2x6k.html (?lan=http://192.168.x.x:8787 or
    localStorage["toogintv_show_ctrl_url"]).
Layout: js/components/stage-lan-sync.js
================================================================================
*/
(function (global) {
  "use strict";

  const STORAGE_KEY = "toogintv_show_ctrl_url";
  const DEFAULT_PORT = "8787";

  let ws = null;
  let reconnectTimer = null;
  let reconnectDelayMs = 600;
  let manualClose = false;
  let lastState = null;
  const listeners = new Set();

  function defaultServerUrl() {
    const params = new URLSearchParams(global.location.search || "");
    const qUrl = params.get("lan") || params.get("controller");
    if (qUrl && qUrl.trim()) return qUrl.trim().replace(/\/+$/, "");

    try {
      const saved = global.localStorage.getItem(STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().replace(/\/+$/, "");
    } catch (_) {}

    const host = global.location.hostname || "127.0.0.1";
    const proto = global.location.protocol === "https:" ? "http:" : (global.location.protocol || "http:");
    return `${proto}//${host}:${DEFAULT_PORT}`;
  }

  let serverUrl = defaultServerUrl();

  function toWsUrl(httpUrl) {
    return httpUrl.replace(/^http:\/\//i, "ws://").replace(/^https:\/\//i, "wss://") + "/ws";
  }

  function emit(eventName, payload) {
    for (const fn of listeners) {
      try {
        fn(eventName, payload);
      } catch (_) {}
    }
  }

  function applyStateToDom(snap) {
    lastState = snap;
    emit("state", snap);

    try {
      global.dispatchEvent(new CustomEvent("toogin:show-state", { detail: snap }));
    } catch (_) {}

    const badge = document.getElementById("lanSyncBadge");
    if (badge) {
      const posSec = Math.max(0, Math.floor((Number(snap.position_ms) || 0) / 1000));
      const mm = String(Math.floor(posSec / 60)).padStart(2, "0");
      const ss = String(posSec % 60).padStart(2, "0");
      badge.textContent = `LAN ${snap.mode || "STANDBY"} · ${mm}:${ss}`;
    }
  }

  function scheduleReconnect() {
    if (manualClose || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      reconnectDelayMs = Math.min(4000, Math.round(reconnectDelayMs * 1.4));
      connect(serverUrl);
    }, reconnectDelayMs);
  }

  function connect(overrideUrl) {
    if (overrideUrl && overrideUrl.trim()) {
      serverUrl = overrideUrl.trim().replace(/\/+$/, "");
      try {
        global.localStorage.setItem(STORAGE_KEY, serverUrl);
      } catch (_) {}
    }
    manualClose = false;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      try {
        ws.onclose = null;
        ws.close();
      } catch (_) {}
      ws = null;
    }

    const wsUrl = toWsUrl(serverUrl);
    emit("status", { connected: false, url: serverUrl, wsUrl });

    try {
      ws = new WebSocket(wsUrl);
    } catch (err) {
      emit("error", { error: String(err) });
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      reconnectDelayMs = 600;
      emit("status", { connected: true, url: serverUrl, wsUrl });
      const badge = document.getElementById("lanSyncBadge");
      if (badge) badge.classList.add("connected");
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg && msg.type === "state" && msg.data) {
          applyStateToDom(msg.data);
        }
      } catch (_) {}
    };

    ws.onclose = () => {
      emit("status", { connected: false, url: serverUrl, wsUrl });
      const badge = document.getElementById("lanSyncBadge");
      if (badge) badge.classList.remove("connected");
      scheduleReconnect();
    };

    ws.onerror = () => {
      emit("error", { error: "WebSocket transport error", wsUrl });
    };
  }

  function disconnect() {
    manualClose = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws) {
      try {
        ws.close();
      } catch (_) {}
      ws = null;
    }
  }

  function sendCommand(cmdObj) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(cmdObj));
    return true;
  }

  async function apiGet(path) {
    const res = await fetch(`${serverUrl}${path}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}`);
    return res.json();
  }

  async function apiPost(path, bodyObj) {
    const res = await fetch(`${serverUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: bodyObj ? JSON.stringify(bodyObj) : undefined,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${path}`);
    return res.json();
  }

  function onEvent(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  global.TooginStageLanSync = {
    connect,
    disconnect,
    sendCommand,
    apiGet,
    apiPost,
    onEvent,
    getState: () => lastState,
    getServerUrl: () => serverUrl,
    setServerUrl: (u) => connect(u),
  };

  if (global.document && global.document.readyState === "loading") {
    global.document.addEventListener("DOMContentLoaded", () => connect());
  } else {
    connect();
  }
})(typeof window !== "undefined" ? window : globalThis);
