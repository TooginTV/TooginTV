/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/guide-tracks-modal.js
Version: 1.1.0
Role: Synchronized 6-Stem Instrument Guide-Track Learning Mixer Modal for the
      Tuesday Tech Trial Console (karaoke/tuesday.html) and Stage HUD.
      - Loads instrument-separated audio stems (vocals, drums, bass, guitar,
        piano, other) from toogin-show-controller (/assets/stems/song_<id>/
        manifest.json or /api/songs/<id>) or local drag-and-drop / file picker.
      - Sample-accurate Web Audio API multi-buffer playback (zero drift) with
        per-instrument GainNode faders (0-150%), Mute (M), Solo (S), live VU
        meters, Master Gain, interactive timeline scrubber, A-B loop learning
        markers, playback speed control (0.50x-1.25x with live BPM readout),
        and 1-click band practice presets (Full Mix, No Guitar, No Bass,
        No Vocals, No Drums, Rhythm Section).
Interactions:
 - Optional companion to karaoke/tuesday.html, js/toogin-music.js, and
   js/components/stage-lan-sync.js.
 - Exposes window.TooginGuideTracksModal.{ensure, open, close, getState}.
Layout: js/components/guide-tracks-modal.js
================================================================================
*/
(function (global) {
  "use strict";

  const M = "tooginSharedGuideTracksModal";
  const STYLE_ID = "toogin-guide-tracks-modal-v100-style";
  const PREF_KEY = "toogintv_guide_tracks_prefs_v1";
  const SERVER_STORAGE_KEY = "toogintv_show_ctrl_url";

  const STEM_DEFS = [
    { id: "vocals", label: "Vocals", color: "#eb74ab", keyHint: "1" },
    { id: "guitar", label: "Guitar", color: "#ffb000", keyHint: "2" },
    { id: "bass",   label: "Bass",   color: "#4ce0e4", keyHint: "3" },
    { id: "drums",  label: "Drums",  color: "#34d399", keyHint: "4" },
    { id: "piano",  label: "Piano",  color: "#a855f7", keyHint: "5" },
    { id: "other",  label: "Other",  color: "#94a3b8", keyHint: "6" }
  ];

  const PRESETS = [
    { id: "full",      label: "Full Mix",      gains: { vocals: 1, guitar: 1, bass: 1, drums: 1, piano: 1, other: 1 } },
    { id: "no_guitar", label: "No Guitar",     gains: { vocals: 1, guitar: 0, bass: 1, drums: 1, piano: 1, other: 1 } },
    { id: "no_bass",   label: "No Bass",       gains: { vocals: 1, guitar: 1, bass: 0, drums: 1, piano: 1, other: 1 } },
    { id: "no_vocals", label: "No Vocals",     gains: { vocals: 0, guitar: 1, bass: 1, drums: 1, piano: 1, other: 1 } },
    { id: "no_drums",  label: "No Drums",      gains: { vocals: 1, guitar: 1, bass: 1, drums: 0, piano: 1, other: 1 } },
    { id: "rhythm",    label: "Drums + Bass",  gains: { vocals: 0, guitar: 0, bass: 1, drums: 1, piano: 0, other: 0 } }
  ];

  let _ctx = null;
  let _audioCtx = null;
  let _masterGain = null;
  let _stems = {};        // id -> { url, buffer, gainNode, analyser, source, volume, muted, solo, loaded, error }
  let _isPlaying = false;
  let _duration = 0;
  let _offsetSec = 0;     // playback position in track seconds when paused or at start
  let _startedAtCtx = 0;  // audioCtx.currentTime when playback started
  let _playbackRate = 1.0;
  let _masterVol = 1.0;
  let _loopA = null;
  let _loopB = null;
  let _loopEnabled = false;
  let _rafId = null;
  let _loadSeq = 0;
  let _keysWired = false;
  let _objectUrls = [];

  function esc(str) {
    if (global.TooginMusic && typeof global.TooginMusic.escapeHtml === "function") {
      return global.TooginMusic.escapeHtml(str);
    }
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function loadPrefs() {
    try {
      return JSON.parse(global.localStorage.getItem(PREF_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function savePrefs() {
    try {
      const vols = {};
      STEM_DEFS.forEach(d => {
        if (_stems[d.id]) vols[d.id] = _stems[d.id].volume;
      });
      global.localStorage.setItem(PREF_KEY, JSON.stringify({
        masterVol: _masterVol,
        playbackRate: _playbackRate,
        volumes: vols
      }));
    } catch (_) {}
  }

  function resolveServerBaseUrl(overrideUrl) {
    if (overrideUrl && String(overrideUrl).trim()) {
      return String(overrideUrl).trim().replace(/\/+$/, "");
    }
    const env = global.__TOOGIN_ENV__ || {};
    if (env.SHOW_CTRL_BASE_URL) return String(env.SHOW_CTRL_BASE_URL).replace(/\/+$/, "");
    try {
      const saved = global.localStorage.getItem(SERVER_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().replace(/\/+$/, "");
    } catch (_) {}
    if (global.location && (global.location.port === "8787" || global.location.port === "3080")) {
      return global.location.origin;
    }
    const host = (global.location && global.location.hostname) || "127.0.0.1";
    if (host === "127.0.0.1" || host === "localhost") {
      return `http://${host}:8787`;
    }
    return "http://100.91.179.124:3080";
  }

  function ensureAudioContext() {
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) throw new Error("Web Audio API is not supported in this browser.");
    if (!_audioCtx) {
      _audioCtx = new AC();
      _masterGain = _audioCtx.createGain();
      _masterGain.gain.value = _masterVol;
      _masterGain.connect(_audioCtx.destination);
    }
    if (_audioCtx.state === "suspended") {
      _audioCtx.resume().catch(() => {});
    }
    return _audioCtx;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement("style");
    st.id = STYLE_ID;
    st.textContent = `
#${M} {
  position: fixed;
  inset: 0;
  z-index: 99985;
  background: rgba(0, 0, 0, 0.88);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  box-sizing: border-box;
  font-family: "Inter", system-ui, -apple-system, sans-serif;
}
#${M}.hidden { display: none !important; }
#${M}_card {
  position: relative;
  width: min(96vw, 1080px);
  max-height: 94dvh;
  background: #0d0d10;
  color: #f4f4f5;
  border: 1.5px solid rgba(76, 224, 228, 0.48);
  border-radius: 14px;
  box-shadow: 0 0 40px rgba(0, 0, 0, 0.82), 0 0 22px rgba(76, 224, 228, 0.16);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.tgm-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.02);
}
.tgm-title {
  margin: 0;
  font-size: 16px;
  font-weight: 900;
  color: #4ce0e4;
  letter-spacing: 0.01em;
}
.tgm-sub {
  margin: 2px 0 0;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: rgba(244, 244, 245, 0.72);
}
.tgm-close {
  width: 32px;
  height: 32px;
  border-radius: 999px;
  border: 1px solid rgba(235, 116, 171, 0.55);
  background: rgba(13, 13, 16, 0.85);
  color: #eb74ab;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  flex-shrink: 0;
}
.tgm-close:hover { background: rgba(235, 116, 171, 0.22); color: #fff; }
.tgm-body {
  padding: 16px 18px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.tgm-transport {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.09);
  border-radius: 12px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tgm-transport-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.tgm-btn {
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.06);
  color: #f4f4f5;
  transition: background 0.12s ease, border-color 0.12s ease;
}
.tgm-btn:hover { background: rgba(255, 255, 255, 0.14); }
.tgm-btn-play {
  background: #eb74ab;
  border-color: #eb74ab;
  color: #0d0d10;
  min-width: 88px;
}
.tgm-btn-play:hover { background: #f28bba; }
.tgm-btn-cyan {
  border-color: rgba(76, 224, 228, 0.55);
  color: #4ce0e4;
  background: rgba(76, 224, 228, 0.12);
}
.tgm-btn-cyan.active {
  background: #4ce0e4;
  color: #0d0d10;
}
.tgm-btn-amber {
  border-color: rgba(255, 176, 0, 0.55);
  color: #ffb000;
  background: rgba(255, 176, 0, 0.10);
}
.tgm-btn-amber.active {
  background: #ffb000;
  color: #0d0d10;
}
.tgm-scrub-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.tgm-time {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  min-width: 84px;
  color: #4ce0e4;
}
.tgm-scrub-bar {
  position: relative;
  flex: 1;
  height: 22px;
  display: flex;
  align-items: center;
  cursor: pointer;
}
.tgm-scrub-track {
  position: relative;
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}
.tgm-scrub-loop {
  position: absolute;
  top: 0;
  bottom: 0;
  background: rgba(255, 176, 0, 0.35);
  pointer-events: none;
}
.tgm-scrub-fill {
  position: absolute;
  top: 0;
  left: 0;
  bottom: 0;
  width: 0%;
  background: linear-gradient(90deg, #4ce0e4, #eb74ab);
  pointer-events: none;
}
.tgm-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.tgm-mixer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}
.tgm-ch {
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.10);
  border-radius: 12px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: border-color 0.14s ease, opacity 0.14s ease;
}
.tgm-ch.dimmed { opacity: 0.45; }
.tgm-ch-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.tgm-ch-name {
  font-size: 12px;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 6px;
}
.tgm-ch-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  display: inline-block;
}
.tgm-ch-pct {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: rgba(244, 244, 245, 0.78);
}
.tgm-meter {
  height: 6px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.09);
  overflow: hidden;
}
.tgm-meter-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  transition: width 0.05s linear;
}
.tgm-slider {
  width: 100%;
  accent-color: #4ce0e4;
  cursor: pointer;
}
.tgm-ch-btns {
  display: flex;
  gap: 6px;
}
.tgm-ms-btn {
  flex: 1;
  padding: 4px 0;
  border-radius: 6px;
  font-size: 10px;
  font-weight: 800;
  cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(255, 255, 255, 0.05);
  color: #f4f4f5;
}
.tgm-ms-btn.mute-on { background: #f43f5e; border-color: #f43f5e; color: #fff; }
.tgm-ms-btn.solo-on { background: #ffb000; border-color: #ffb000; color: #0d0d10; }
.tgm-status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: rgba(244, 244, 245, 0.75);
  padding-top: 8px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}
.tgm-dropzone {
  border: 1px dashed rgba(76, 224, 228, 0.42);
  border-radius: 10px;
  padding: 8px 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  background: rgba(76, 224, 228, 0.04);
}
.tgm-dropzone.dragover {
  background: rgba(76, 224, 228, 0.16);
  border-color: #4ce0e4;
}
@media (max-width: 640px) {
  #${M} { padding: 0; }
  #${M}_card { width: 100vw; max-height: 100dvh; height: 100dvh; border-radius: 0; border: none; }
}
`;
    document.head.appendChild(st);
  }

  function ensure() {
    ensureStyles();
    let modal = document.getElementById(M);
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = M;
    modal.className = "hidden";
    modal.innerHTML = `
      <div id="${M}_card" role="dialog" aria-modal="true" aria-label="Guide Tracks Stem Mixer">
        <div class="tgm-header">
          <div>
            <h2 id="${M}_title" class="tgm-title">Guide Tracks Mixer</h2>
            <p id="${M}_sub" class="tgm-sub">6-Stem Instrument Learning Player</p>
          </div>
          <button type="button" id="${M}_close" class="tgm-close" title="Close (Esc)">&#10005;</button>
        </div>

        <div class="tgm-body">
          <div class="tgm-transport">
            <div class="tgm-transport-row">
              <button type="button" id="${M}_play" class="tgm-btn tgm-btn-play">&#9654; Play</button>
              <button type="button" id="${M}_stop" class="tgm-btn">&#9632; Stop</button>
              <button type="button" id="${M}_setA" class="tgm-btn tgm-btn-amber" title="Set Loop Point A">Set A</button>
              <button type="button" id="${M}_setB" class="tgm-btn tgm-btn-amber" title="Set Loop Point B">Set B</button>
              <button type="button" id="${M}_loopToggle" class="tgm-btn tgm-btn-amber" title="Toggle A-B Loop (L)">Loop: OFF</button>
              <button type="button" id="${M}_loopClear" class="tgm-btn" title="Clear A-B Loop">Clear A-B</button>

              <div style="margin-left:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <label style="font-size:11px;display:flex;align-items:center;gap:6px;">
                  <span style="opacity:.75;">Speed:</span>
                  <input id="${M}_speed" type="range" min="0.5" max="1.25" step="0.05" value="1" style="width:90px;accent-color:#eb74ab;" />
                  <span id="${M}_speedVal" class="tgm-ch-pct">1.00x</span>
                </label>
                <label style="font-size:11px;display:flex;align-items:center;gap:6px;">
                  <span style="opacity:.75;">Master:</span>
                  <input id="${M}_master" type="range" min="0" max="1.5" step="0.02" value="1" style="width:84px;accent-color:#4ce0e4;" />
                  <span id="${M}_masterVal" class="tgm-ch-pct">100%</span>
                </label>
              </div>
            </div>

            <div class="tgm-scrub-wrap">
              <span id="${M}_timeCur" class="tgm-time">0:00 / 0:00</span>
              <div id="${M}_scrubBar" class="tgm-scrub-bar" title="Click to seek">
                <div class="tgm-scrub-track">
                  <div id="${M}_scrubLoop" class="tgm-scrub-loop" style="display:none;"></div>
                  <div id="${M}_scrubFill" class="tgm-scrub-fill"></div>
                </div>
              </div>
              <span id="${M}_bpmLive" class="tgm-ch-pct"></span>
            </div>

            <div class="tgm-presets" id="${M}_presets">
              <span style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;opacity:.65;margin-right:4px;">Quick Mix:</span>
              ${PRESETS.map(p => `<button type="button" class="tgm-btn tgm-btn-cyan" data-preset="${p.id}">${esc(p.label)}</button>`).join("")}
            </div>
          </div>

          <div id="${M}_mixer" class="tgm-mixer-grid"></div>

          <div id="${M}_dropzone" class="tgm-dropzone">
            <span>Drop local stem files (<code>vocals</code>, <code>guitar</code>, <code>bass</code>, <code>drums</code>, <code>piano</code>, <code>other</code> .mp3/.wav) here or load from disk:</span>
            <label class="tgm-btn tgm-btn-cyan" style="cursor:pointer;">
              Load Local Stems
              <input id="${M}_fileInput" type="file" accept="audio/*" multiple style="display:none;" />
            </label>
          </div>

          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 12px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.10);font-size:11px;">
            <span style="opacity:.75;font-weight:700;">Stem Host:</span>
            <input id="${M}_serverInput" type="text" placeholder="http://100.91.179.124:3080" style="flex:1;min-width:190px;background:rgba(0,0,0,0.45);color:#e5e7eb;border:1px solid rgba(255,255,255,0.16);border-radius:7px;padding:4px 8px;font-family:monospace;font-size:11px;" />
            <button type="button" id="${M}_hostT0ddd" class="tgm-btn" style="padding:4px 8px;font-size:10px;">T0DDD-1</button>
            <button type="button" id="${M}_hostLocal" class="tgm-btn" style="padding:4px 8px;font-size:10px;">Local :8787</button>
            <button type="button" id="${M}_reloadStems" class="tgm-btn" style="padding:4px 10px;font-size:10px;border-color:rgba(76,224,228,0.5);color:#4ce0e4;">Reload Stems</button>
          </div>
          <div class="tgm-status-bar">
            <span id="${M}_status">Ready.</span>
            <span style="opacity:.65;">Keys: Space Play/Pause &bull; L Loop &bull; 1-6 Mute Stem &bull; Esc Close</span>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    // Wire static controls
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${M}_close`).onclick = close;
    document.getElementById(`${M}_play`).onclick = togglePlay;
    document.getElementById(`${M}_stop`).onclick = stopPlayback;
    const srvInp = document.getElementById(`${M}_serverInput`);
    if (srvInp) srvInp.value = resolveServerBaseUrl();
    const applyServerAndReload = (url) => {
      const clean = String(url || "").trim().replace(/\/+$/, "");
      if (srvInp) srvInp.value = clean;
      try { global.localStorage.setItem(SERVER_STORAGE_KEY, clean); } catch (_) {}
      if (_ctx && _ctx.song) {
        _ctx.serverUrl = clean;
        stopPlayback();
        initStemState();
        renderMixerGrid();
        fetchStemManifestAndAudio(_ctx.song, ++_loadSeq);
      }
    };
    const btnT0 = document.getElementById(`${M}_hostT0ddd`);
    if (btnT0) btnT0.onclick = () => applyServerAndReload("http://100.91.179.124:3080");
    const btnLoc = document.getElementById(`${M}_hostLocal`);
    if (btnLoc) btnLoc.onclick = () => applyServerAndReload("http://127.0.0.1:8787");
    const btnRel = document.getElementById(`${M}_reloadStems`);
    if (btnRel) btnRel.onclick = () => applyServerAndReload(srvInp ? srvInp.value : "");

    document.getElementById(`${M}_setA`).onclick = () => {
      const t = getCurrentTrackTime();
      _loopA = t;
      if (_loopB != null && _loopB <= _loopA + 0.25) { _loopB = null; _loopEnabled = false; }
      updateLoopUi();
    };
    document.getElementById(`${M}_setB`).onclick = () => {
      const t = getCurrentTrackTime();
      if (_loopA != null && t <= _loopA + 0.25) {
        setStatus("Move playhead past Marker A to set Marker B.");
        return;
      }
      _loopB = t;
      if (_loopA != null && _loopB > _loopA + 0.25) _loopEnabled = true;
      updateLoopUi();
    };
    document.getElementById(`${M}_loopToggle`).onclick = () => {
      if (_loopA != null && _loopB != null && _loopB > _loopA) {
        _loopEnabled = !_loopEnabled;
        updateLoopUi();
        if (_loopEnabled && _isPlaying && getCurrentTrackTime() >= _loopB) {
          startFrom(_loopA);
        }
      } else {
        setStatus("Set A and B markers first to enable looping.");
      }
    };
    document.getElementById(`${M}_loopClear`).onclick = () => {
      _loopA = null;
      _loopB = null;
      _loopEnabled = false;
      updateLoopUi();
    };

    document.getElementById(`${M}_speed`).oninput = (e) => {
      const nextRate = Number(e.target.value) || 1.0;
      setPlaybackRate(nextRate);
    };
    document.getElementById(`${M}_master`).oninput = (e) => {
      _masterVol = Number(e.target.value);
      if (_masterGain && _audioCtx) {
        _masterGain.gain.setTargetAtTime(_masterVol, _audioCtx.currentTime, 0.015);
      }
      document.getElementById(`${M}_masterVal`).textContent = `${Math.round(_masterVol * 100)}%`;
      savePrefs();
    };

    document.getElementById(`${M}_scrubBar`).addEventListener("click", (e) => {
      if (_duration <= 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      seekTo(ratio * _duration);
    });

    document.getElementById(`${M}_presets`).addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preset]");
      if (!btn) return;
      applyPreset(btn.getAttribute("data-preset"));
    });

    const dz = document.getElementById(`${M}_dropzone`);
    dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("dragover"); });
    dz.addEventListener("dragleave", () => dz.classList.remove("dragover"));
    dz.addEventListener("drop", (e) => {
      e.preventDefault();
      dz.classList.remove("dragover");
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        loadLocalFiles(e.dataTransfer.files);
      }
    });
    document.getElementById(`${M}_fileInput`).onchange = (e) => {
      if (e.target.files && e.target.files.length) {
        loadLocalFiles(e.target.files);
        e.target.value = "";
      }
    };

    if (!_keysWired) {
      _keysWired = true;
      global.addEventListener("toogin:prefs-changed", () => {
        if (_ctx && _ctx.song) renderHeaderMeta(_ctx.song);
      });
      global.addEventListener("keydown", (ev) => {
        const m = document.getElementById(M);
        if (!m || m.classList.contains("hidden")) return;
        if (["INPUT", "TEXTAREA", "SELECT"].includes((ev.target && ev.target.tagName) || "")) return;
        if (ev.key === "Escape") { ev.preventDefault(); ev.stopImmediatePropagation(); close(); }
        else if (ev.code === "Space") { ev.preventDefault(); ev.stopImmediatePropagation(); togglePlay(); }
        else if (ev.key === "l" || ev.key === "L") {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          const btn = document.getElementById(`${M}_loopToggle`);
          if (btn) btn.click();
        } else if (/^[1-6]$/.test(ev.key)) {
          const def = STEM_DEFS[Number(ev.key) - 1];
          if (def && _stems[def.id] && _stems[def.id].loaded) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            _stems[def.id].muted = !_stems[def.id].muted;
            applyAllGains();
            syncMixerUi();
          }
        }
      }, true);
    }

    return modal;
  }

  function renderHeaderMeta(song) {
    const subEl = document.getElementById(`${M}_sub`);
    if (!subEl || !song) return;
    const TM = global.TooginMusic;
    const rawKey = song.toogin_preferred_key || song.original_key || "";
    const dispKey = rawKey ? (TM && typeof TM.formatKey === "function" ? TM.formatKey(rawKey) : rawKey) : "";
    const meta = [];
    if (dispKey) meta.push(`Key ${dispKey}`);
    if (song.tuning_offset) meta.push(song.tuning_offset);
    if (song.bpm != null) meta.push(`${Math.round(Number(song.bpm))} BPM`);
    subEl.textContent = meta.length ? `Guide Tracks · ${meta.join(" · ")}` : "6-Stem Instrument Learning Player";
  }

  function setStatus(msg) {
    const el = document.getElementById(`${M}_status`);
    if (el) el.textContent = msg;
  }

  function initStemState() {
    const prefs = loadPrefs();
    const savedVols = prefs.volumes || {};
    _masterVol = Number.isFinite(Number(prefs.masterVol)) ? Number(prefs.masterVol) : 1.0;
    _playbackRate = Number.isFinite(Number(prefs.playbackRate)) ? Number(prefs.playbackRate) : 1.0;

    _stems = {};
    STEM_DEFS.forEach(d => {
      _stems[d.id] = {
        id: d.id,
        label: d.label,
        color: d.color,
        url: null,
        buffer: null,
        gainNode: null,
        analyser: null,
        source: null,
        volume: Number.isFinite(Number(savedVols[d.id])) ? Number(savedVols[d.id]) : 1.0,
        muted: false,
        solo: false,
        loaded: false,
        error: null
      };
    });

    const spEl = document.getElementById(`${M}_speed`);
    const spVal = document.getElementById(`${M}_speedVal`);
    const mEl = document.getElementById(`${M}_master`);
    const mVal = document.getElementById(`${M}_masterVal`);
    if (spEl) spEl.value = String(_playbackRate);
    if (spVal) spVal.textContent = `${_playbackRate.toFixed(2)}x`;
    if (mEl) mEl.value = String(_masterVol);
    if (mVal) mVal.textContent = `${Math.round(_masterVol * 100)}%`;
    updateBpmReadout();
  }

  function updateBpmReadout() {
    const el = document.getElementById(`${M}_bpmLive`);
    if (!el) return;
    const baseBpm = _ctx && _ctx.song && _ctx.song.bpm ? Number(_ctx.song.bpm) : null;
    if (baseBpm && Number.isFinite(baseBpm)) {
      const eff = Math.round(baseBpm * _playbackRate);
      el.textContent = `${eff} BPM`;
    } else {
      el.textContent = "";
    }
  }

  function effectiveGainFor(st) {
    const anySolo = STEM_DEFS.some(d => _stems[d.id] && _stems[d.id].solo);
    if (st.muted) return 0;
    if (anySolo && !st.solo) return 0;
    return Math.max(0, st.volume);
  }

  function applyAllGains() {
    if (!_audioCtx) return;
    const now = _audioCtx.currentTime;
    STEM_DEFS.forEach(d => {
      const st = _stems[d.id];
      if (st && st.gainNode) {
        st.gainNode.gain.setTargetAtTime(effectiveGainFor(st), now, 0.015);
      }
    });
  }

  function applyPreset(presetId) {
    const p = PRESETS.find(x => x.id === presetId);
    if (!p) return;
    STEM_DEFS.forEach(d => {
      const st = _stems[d.id];
      if (!st) return;
      st.solo = false;
      const g = p.gains[d.id];
      if (g === 0) {
        st.muted = true;
      } else {
        st.muted = false;
        st.volume = g;
      }
    });
    applyAllGains();
    renderMixerGrid();
    savePrefs();
    setStatus(`Applied mix preset: ${p.label}`);
  }

  function renderMixerGrid() {
    const grid = document.getElementById(`${M}_mixer`);
    if (!grid) return;
    const anySolo = STEM_DEFS.some(d => _stems[d.id] && _stems[d.id].solo);

    grid.innerHTML = STEM_DEFS.map(d => {
      const st = _stems[d.id];
      const dimmed = !st.loaded || st.muted || (anySolo && !st.solo);
      const pct = Math.round(st.volume * 100);
      const statusTxt = st.loaded ? `${pct}%` : (st.error ? "Missing" : "Not loaded");
      return `
        <div class="tgm-ch ${dimmed ? "dimmed" : ""}" data-stem="${d.id}" style="border-color:${st.loaded ? d.color + "55" : "rgba(255,255,255,0.08)"};">
          <div class="tgm-ch-head">
            <span class="tgm-ch-name">
              <span class="tgm-ch-dot" style="background:${d.color};"></span>
              ${esc(d.label)}
            </span>
            <span class="tgm-ch-pct" id="${M}_pct_${d.id}">${esc(statusTxt)}</span>
          </div>
          <div class="tgm-meter">
            <div class="tgm-meter-fill" id="${M}_vu_${d.id}" style="background:${d.color};"></div>
          </div>
          <input type="range" class="tgm-slider" min="0" max="1.5" step="0.02" value="${st.volume}"
                 data-vol="${d.id}" ${st.loaded ? "" : "disabled"} style="accent-color:${d.color};" />
          <div class="tgm-ch-btns">
            <button type="button" class="tgm-ms-btn ${st.muted ? "mute-on" : ""}" data-mute="${d.id}" ${st.loaded ? "" : "disabled"}>M</button>
            <button type="button" class="tgm-ms-btn ${st.solo ? "solo-on" : ""}" data-solo="${d.id}" ${st.loaded ? "" : "disabled"}>S</button>
          </div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll("[data-vol]").forEach(inp => {
      inp.oninput = (e) => {
        const id = e.target.getAttribute("data-vol");
        const st = _stems[id];
        if (!st) return;
        st.volume = Number(e.target.value);
        if (st.volume > 0 && st.muted) st.muted = false;
        const pctEl = document.getElementById(`${M}_pct_${id}`);
        if (pctEl) pctEl.textContent = `${Math.round(st.volume * 100)}%`;
        applyAllGains();
        savePrefs();
      };
    });
    grid.querySelectorAll("[data-mute]").forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-mute");
        if (!_stems[id] || !_stems[id].loaded) return;
        _stems[id].muted = !_stems[id].muted;
        applyAllGains();
        syncMixerUi();
      };
    });
    grid.querySelectorAll("[data-solo]").forEach(btn => {
      btn.onclick = () => {
        const id = btn.getAttribute("data-solo");
        if (!_stems[id] || !_stems[id].loaded) return;
        _stems[id].solo = !_stems[id].solo;
        applyAllGains();
        syncMixerUi();
      };
    });
  }

  function syncMixerUi() {
    const grid = document.getElementById(`${M}_mixer`);
    if (!grid) return;
    const anySolo = STEM_DEFS.some(d => _stems[d.id] && _stems[d.id].solo);
    STEM_DEFS.forEach(d => {
      const st = _stems[d.id];
      if (!st) return;
      const card = grid.querySelector(`[data-stem="${d.id}"]`);
      if (!card) return;
      const dimmed = !st.loaded || st.muted || (anySolo && !st.solo);
      card.classList.toggle("dimmed", dimmed);
      const mBtn = card.querySelector(`[data-mute="${d.id}"]`);
      if (mBtn) mBtn.classList.toggle("mute-on", !!st.muted);
      const sBtn = card.querySelector(`[data-solo="${d.id}"]`);
      if (sBtn) sBtn.classList.toggle("solo-on", !!st.solo);
      const pctEl = document.getElementById(`${M}_pct_${d.id}`);
      if (pctEl && st.loaded) pctEl.textContent = `${Math.round(st.volume * 100)}%`;
    });
  }

  function stopSourcesOnly() {
    STEM_DEFS.forEach(d => {
      const st = _stems[d.id];
      if (st && st.source) {
        try { st.source.onended = null; st.source.stop(); st.source.disconnect(); } catch (_) {}
        st.source = null;
      }
    });
  }

  function getCurrentTrackTime() {
    if (!_isPlaying || !_audioCtx) return _offsetSec;
    const elapsed = (_audioCtx.currentTime - _startedAtCtx) * _playbackRate;
    return Math.max(0, Math.min(_duration || 0, _offsetSec + elapsed));
  }

  async function startFrom(sec) {
    const loadedStems = STEM_DEFS.map(d => _stems[d.id]).filter(s => s && s.loaded && s.buffer);
    if (!loadedStems.length) {
      setStatus("No stems loaded yet. Connect to T0DDD-1 / Show Controller or drop local stem files.");
      return;
    }
    const ctx = ensureAudioContext();
    if (ctx.state === "suspended") {
      try { await ctx.resume(); } catch (_) {}
    }
    stopSourcesOnly();

    _offsetSec = Math.max(0, Math.min(_duration, Number(sec) || 0));
    const startAt = ctx.currentTime + 0.03; // 30ms lookahead for sample-accurate multi-stem sync
    _startedAtCtx = startAt;

    loadedStems.forEach(st => {
      const src = ctx.createBufferSource();
      src.buffer = st.buffer;
      src.playbackRate.value = _playbackRate;

      if (!st.gainNode) {
        st.gainNode = ctx.createGain();
        st.analyser = ctx.createAnalyser();
        st.analyser.fftSize = 256;
        st.gainNode.connect(st.analyser);
        st.analyser.connect(_masterGain);
      }
      st.gainNode.gain.setValueAtTime(effectiveGainFor(st), ctx.currentTime);
      src.connect(st.gainNode);

      const safeOffset = Math.min(_offsetSec, Math.max(0, st.buffer.duration - 0.02));
      src.start(startAt, safeOffset);
      st.source = src;
    });

    _isPlaying = true;
    updatePlayButton();
    startRafLoop();
  }

  function pausePlayback() {
    if (!_isPlaying) return;
    _offsetSec = getCurrentTrackTime();
    stopSourcesOnly();
    _isPlaying = false;
    updatePlayButton();
    stopRafLoop();
    updateTimeUi(_offsetSec);
  }

  function stopPlayback() {
    stopSourcesOnly();
    _isPlaying = false;
    _offsetSec = 0;
    updatePlayButton();
    stopRafLoop();
    updateTimeUi(0);
    STEM_DEFS.forEach(d => {
      const vu = document.getElementById(`${M}_vu_${d.id}`);
      if (vu) vu.style.width = "0%";
    });
  }

  function togglePlay() {
    if (_isPlaying) pausePlayback();
    else startFrom(_offsetSec >= _duration - 0.1 ? 0 : _offsetSec);
  }

  function seekTo(sec) {
    const clamped = Math.max(0, Math.min(_duration, sec));
    if (_isPlaying) startFrom(clamped);
    else {
      _offsetSec = clamped;
      updateTimeUi(clamped);
    }
  }

  function setPlaybackRate(rate) {
    const wasPlaying = _isPlaying;
    const cur = getCurrentTrackTime();
    _playbackRate = Math.max(0.5, Math.min(1.25, rate));
    const spVal = document.getElementById(`${M}_speedVal`);
    if (spVal) spVal.textContent = `${_playbackRate.toFixed(2)}x`;
    updateBpmReadout();
    savePrefs();
    if (wasPlaying) startFrom(cur);
  }

  function updatePlayButton() {
    const btn = document.getElementById(`${M}_play`);
    if (!btn) return;
    btn.innerHTML = _isPlaying ? "&#10074;&#10074; Pause" : "&#9654; Play";
  }

  function updateLoopUi() {
    const btn = document.getElementById(`${M}_loopToggle`);
    const bar = document.getElementById(`${M}_scrubLoop`);
    if (btn) {
      btn.textContent = _loopEnabled ? `Loop: ${fmtTime(_loopA)}-${fmtTime(_loopB)}` : "Loop: OFF";
      btn.classList.toggle("active", _loopEnabled);
    }
    if (bar && _duration > 0 && _loopA != null && _loopB != null && _loopB > _loopA) {
      bar.style.display = "block";
      bar.style.left = `${(_loopA / _duration) * 100}%`;
      bar.style.width = `${((_loopB - _loopA) / _duration) * 100}%`;
    } else if (bar) {
      bar.style.display = "none";
    }
  }

  function updateTimeUi(cur) {
    const tEl = document.getElementById(`${M}_timeCur`);
    const fEl = document.getElementById(`${M}_scrubFill`);
    if (tEl) tEl.textContent = `${fmtTime(cur)} / ${fmtTime(_duration)}`;
    if (fEl) fEl.style.width = _duration > 0 ? `${Math.min(100, (cur / _duration) * 100)}%` : "0%";
  }

  function stopRafLoop() {
    if (_rafId) { cancelAnimationFrame(_rafId); _rafId = null; }
  }

  function startRafLoop() {
    stopRafLoop();
    const tmpBuf = new Uint8Array(128);
    function tick() {
      if (!_isPlaying) return;
      const cur = getCurrentTrackTime();
      if (_loopEnabled && _loopA != null && _loopB != null && cur >= _loopB) {
        startFrom(_loopA);
        return;
      }
      if (_duration > 0 && cur >= _duration) {
        stopPlayback();
        return;
      }
      updateTimeUi(cur);

      STEM_DEFS.forEach(d => {
        const st = _stems[d.id];
        const vu = document.getElementById(`${M}_vu_${d.id}`);
        if (!vu) return;
        if (st && st.analyser && st.loaded) {
          st.analyser.getByteTimeDomainData(tmpBuf);
          let peak = 0;
          for (let i = 0; i < tmpBuf.length; i++) {
            const v = Math.abs(tmpBuf[i] - 128) / 128;
            if (v > peak) peak = v;
          }
          vu.style.width = `${Math.min(100, Math.round(peak * 180))}%`;
        } else {
          vu.style.width = "0%";
        }
      });

      _rafId = requestAnimationFrame(tick);
    }
    _rafId = requestAnimationFrame(tick);
  }

  async function decodeAndAttachStem(id, arrayBuffer, seq) {
    const ctx = ensureAudioContext();
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (seq !== _loadSeq) return;
    const st = _stems[id];
    if (!st) return;
    st.buffer = decoded;
    st.loaded = true;
    st.error = null;
    if (decoded.duration > _duration) _duration = decoded.duration;
  }

  async function fetchStemManifestAndAudio(song, seq) {
    const base = resolveServerBaseUrl(_ctx && _ctx.serverUrl);
    const sid = song.song_id || song.id;
    let stemUrls = (_ctx && _ctx.stems && typeof _ctx.stems === "object") ? { ..._ctx.stems } : {};

    if (!Object.keys(stemUrls).length && sid != null) {
      setStatus(`Checking Show Controller (${base}) for song #${sid} stems...`);
      const candidates = [
        `${base}/assets/stems/song_${sid}/manifest.json`,
        `${base}/stems/song_${sid}/manifest.json`,
        `${base}/api/songs/${sid}`
      ];
      for (const url of candidates) {
        try {
          const resp = await fetch(url, { mode: "cors" });
          if (!resp.ok) continue;
          const data = await resp.json();
          const rawStems = data.stems || (data.song && data.song.stems) || null;
          if (rawStems && typeof rawStems === "object") {
            Object.entries(rawStems).forEach(([k, v]) => {
              const key = String(k).toLowerCase();
              const rel = typeof v === "string" ? v : (v && (v.url || v.file));
              if (!rel) return;
              stemUrls[key] = /^https?:\/\//i.test(rel) ? rel : `${base}${rel.startsWith("/") ? "" : "/"}${rel}`;
            });
            break;
          }
        } catch (_) {}
      }
    }

    const keys = Object.keys(stemUrls).filter(k => _stems[k]);
    if (!keys.length) {
      setStatus("No remote stems found for this song yet — drop local stem audio files below to practice immediately.");
      renderMixerGrid();
      return;
    }

    setStatus(`Loading ${keys.length} instrument stems...`);
    let loadedCount = 0;
    await Promise.all(keys.map(async (k) => {
      try {
        const resp = await fetch(stemUrls[k], { mode: "cors" });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const buf = await resp.arrayBuffer();
        await decodeAndAttachStem(k, buf, seq);
        loadedCount++;
      } catch (err) {
        if (_stems[k]) _stems[k].error = String(err.message || err);
      }
    }));

    if (seq !== _loadSeq) return;
    renderMixerGrid();
    updateTimeUi(0);
    updateLoopUi();
    setStatus(loadedCount > 0
      ? `Loaded ${loadedCount}/${keys.length} stems (${fmtTime(_duration)}). Ready to play!`
      : "Could not decode remote stems. Drop local audio files below.");
  }

  async function loadLocalFiles(fileList) {
    stopPlayback();
    const seq = ++_loadSeq;
    _duration = 0;
    let matched = 0;
    setStatus("Decoding local stem files...");

    for (const file of Array.from(fileList)) {
      const low = file.name.toLowerCase();
      let stemId = STEM_DEFS.find(d => low.includes(d.id))?.id || null;
      if (!stemId && low.includes("vox")) stemId = "vocals";
      if (!stemId && low.includes("gtr")) stemId = "guitar";
      if (!stemId && low.includes("key")) stemId = "piano";
      if (!stemId) stemId = "other";

      try {
        const ab = await file.arrayBuffer();
        await decodeAndAttachStem(stemId, ab, seq);
        matched++;
      } catch (err) {
        if (_stems[stemId]) _stems[stemId].error = String(err.message || err);
      }
    }
    if (seq !== _loadSeq) return;
    renderMixerGrid();
    updateTimeUi(0);
    updateLoopUi();
    setStatus(`Loaded ${matched} local stem file(s) (${fmtTime(_duration)}). Press Play or Space.`);
  }

  function open(ctx) {
    if (!ctx || !ctx.song) return;
    const modal = ensure();
    stopPlayback();
    _loadSeq++;
    const seq = _loadSeq;
    _ctx = ctx;
    _duration = 0;
    _offsetSec = 0;
    _loopA = null;
    _loopB = null;
    _loopEnabled = false;

    initStemState();

    const s = ctx.song;
    const titleEl = document.getElementById(`${M}_title`);
    const subEl = document.getElementById(`${M}_sub`);
    if (titleEl) titleEl.textContent = `${s.song_name || "Untitled"}${s.artist ? " — " + s.artist : ""}`;
    renderHeaderMeta(s);

    renderMixerGrid();
    updateTimeUi(0);
    updateLoopUi();
    modal.classList.remove("hidden");

    fetchStemManifestAndAudio(s, seq);
  }

  function close() {
    _loadSeq++;
    stopPlayback();
    _objectUrls.forEach(u => { try { URL.revokeObjectURL(u); } catch (_) {} });
    _objectUrls = [];
    const modal = document.getElementById(M);
    if (modal) modal.classList.add("hidden");
  }

  function getState() {
    return {
      isPlaying: _isPlaying,
      currentTime: getCurrentTrackTime(),
      duration: _duration,
      playbackRate: _playbackRate,
      masterVol: _masterVol,
      loopA: _loopA,
      loopB: _loopB,
      loopEnabled: _loopEnabled,
      stems: STEM_DEFS.map(d => ({
        id: d.id,
        loaded: Boolean(_stems[d.id] && _stems[d.id].loaded),
        volume: _stems[d.id] ? _stems[d.id].volume : 1,
        muted: Boolean(_stems[d.id] && _stems[d.id].muted),
        solo: Boolean(_stems[d.id] && _stems[d.id].solo)
      }))
    };
  }

  global.TooginGuideTracksModal = { ensure, open, close, getState };
})(window);
