/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/chart-viewer.js
Version: 4.3.3
Role: Standalone modular Full-Bleed Chord Chart & Instrument Cue Viewer.
  - Full-bleed modal & Stage HUD compact mode: chart covers 100% of the modal
    or panel edge-to-edge with zero wasted static headers/footers and floating
    translucent Cyan/Pink controls (tap chart canvas to dim/wake controls).
  - True 90°/270° rotation sizing via ResizeObserver + naturalWidth/Height math:
    upscales or downscales cropped paper cleanly to touch the modal edges at
    any orientation, with 1-tap Fit (contain) / Fill (width + scroll) toggle.
  - Auto-selects Bass / Lead Guitar / Rhythm Guitar charts from Gear
    instrument_type with automatic fallback to guitar_chart_* if absent, plus
    1-click Picture / Text toggle and debounced DB rotation persistence.
  - Shows floating Standby / Swap Instrument Cue pill matching
    toogin_band_instruments (Primary Tuning first, Secondary Tuning fallback).
Interactions:
  - Depends on js/toogin-music.js (window.TooginMusic).
  - Mounted by karaoke/tuesday.html, karaoke/queue.html,
    karaoke/obs-stage-4n8v2x6k.html, and js/components/chart-modal.js.
Layout: js/components/chart-viewer.js
================================================================================
*/
(function (global) {
  "use strict";

  const TEXT_ZOOM_KEY = "toogintv_chart_text_zoom_v1";
  function loadTextZoom() {
    try {
      const v = parseFloat(localStorage.getItem(TEXT_ZOOM_KEY) || "1");
      return Number.isFinite(v) ? Math.max(0.6, Math.min(2.4, v)) : 1;
    } catch (_) { return 1; }
  }
  function saveTextZoom(v) {
    try { localStorage.setItem(TEXT_ZOOM_KEY, String(v)); } catch (_) {}
  }


  function ensureViewerStyles() {
    if (document.getElementById("toogin-cv-v431-style")) return;
    const oldSt = document.getElementById("toogin-cv-v430-style");
    if (oldSt) oldSt.remove();
    const st = document.createElement("style");
    st.id = "toogin-cv-v431-style";
    st.textContent = `
.tcv-root {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: #0d0d0d;
  color: #f4f4f5;
  overflow: hidden;
  container-type: inline-size;
  font-family: system-ui, -apple-system, sans-serif;
}
.tcv-root.tcv-inline {
  min-height: 360px;
  border-radius: 10px;
}
.tcv-stage {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: #0d0d0d;
  user-select: none;
  -webkit-user-select: none;
}
.tcv-stage.tcv-fill {
  display: block;
  overflow: auto;
  text-align: center;
  padding: 0;
}
.tcv-rot-box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.tcv-img {
  display: block;
  max-width: none !important;
  max-height: none !important;
  transform-origin: center center;
  transition: transform 0.14s ease;
  border-radius: 2px;
}
.tcv-text-stage {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  padding: 54px 16px 56px;
  background: #0d0d0d;
  box-sizing: border-box;
}
.tcv-root.tcv-compact .tcv-text-stage {
  padding: 40px 10px 42px;
}
.tcv-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  text-align: center;
  color: rgba(244, 244, 245, 0.72);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
}
.tcv-float {
  position: absolute;
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 7px;
  border-radius: 999px;
  background: rgba(13, 13, 13, 0.74);
  border: 1px solid rgba(76, 224, 228, 0.36);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  transition: opacity 0.18s ease, transform 0.14s ease;
  max-width: calc(100% - 16px);
}
.tcv-float-tl { top: 8px; left: 8px; max-width: min(56%, calc(100% - 220px)); }
.tcv-float-tr { top: 8px; right: 8px; flex-wrap: nowrap; }
.tcv-float-bl { bottom: 8px; left: 8px; border-radius: 12px; padding: 6px 10px; max-width: min(74%, 560px); }
.tcv-float-br { bottom: 8px; right: 8px; }
.tcv-edge-btn {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 25;
  width: 38px;
  height: 54px;
  border-radius: 12px;
  border: 1px solid rgba(76, 224, 228, 0.42);
  background: rgba(13, 13, 13, 0.68);
  color: #4ce0e4;
  font-size: 20px;
  font-weight: 800;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  touch-action: manipulation;
  transition: opacity 0.18s ease, background 0.12s ease, border-color 0.12s ease;
}
.tcv-edge-btn:hover {
  background: rgba(76, 224, 228, 0.20);
  border-color: #4ce0e4;
}
.tcv-edge-left { left: 8px; }
.tcv-edge-right { right: 8px; }
.tcv-root.tcv-chrome-dim .tcv-float,
.tcv-root.tcv-chrome-dim .tcv-edge-btn {
  opacity: 0.14;
}
.tcv-root.tcv-chrome-dim .tcv-float:hover,
.tcv-root.tcv-chrome-dim .tcv-edge-btn:hover {
  opacity: 1;
}
.tcv-title-wrap {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  overflow: hidden;
}
.tcv-title {
  color: #4ce0e4;
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tcv-meta {
  color: rgba(244, 244, 245, 0.72);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tcv-pill-btn {
  appearance: none;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(26, 26, 30, 0.82);
  color: #e4e4e7;
  border-radius: 999px;
  padding: 4px 8px;
  font-size: 10px;
  font-weight: 700;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  line-height: 1.1;
  cursor: pointer;
  white-space: nowrap;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  touch-action: manipulation;
}
.tcv-pill-btn:hover { border-color: #4ce0e4; color: #4ce0e4; }
.tcv-pill-btn.active-cyan {
  background: rgba(76, 224, 228, 0.22);
  border-color: #4ce0e4;
  color: #4ce0e4;
}
.tcv-pill-btn.active-pink {
  background: rgba(235, 116, 171, 0.22);
  border-color: #eb74ab;
  color: #eb74ab;
}
.tcv-pill-btn.close-btn {
  width: 26px;
  height: 26px;
  padding: 0;
  font-size: 13px;
  border-color: rgba(235, 116, 171, 0.55);
  color: #eb74ab;
}
.tcv-pill-btn.close-btn:hover {
  background: rgba(235, 116, 171, 0.25);
  color: #ffffff;
}
.tcv-sep {
  width: 1px;
  height: 14px;
  background: rgba(255, 255, 255, 0.18);
  margin: 0 1px;
  flex-shrink: 0;
}
.tcv-cue-badge {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  margin-right: 6px;
}
@keyframes tcv-swap-flash-bg {
  0%, 100% {
    background: rgba(225, 29, 108, 0.95);
    box-shadow: inset 0 0 0 10px #ffb000, inset 0 0 72px rgba(255, 176, 0, 0.72);
  }
  50% {
    background: rgba(15, 6, 18, 0.95);
    box-shadow: inset 0 0 0 12px #eb74ab, inset 0 0 84px rgba(235, 116, 171, 0.82);
  }
}
@keyframes tcv-swap-flash-text {
  0%, 100% {
    color: #ffffff;
    transform: scale(1);
    text-shadow: 0 6px 30px rgba(0, 0, 0, 0.9), 0 0 28px rgba(255, 176, 0, 0.85);
  }
  50% {
    color: #ffb000;
    transform: scale(1.03);
    text-shadow: 0 6px 34px rgba(0, 0, 0, 0.95), 0 0 36px rgba(235, 116, 171, 0.95);
  }
}
@keyframes tcv-swap-pill-pulse {
  0%, 100% {
    background: rgba(225, 29, 108, 0.88);
    border-color: #ffb000;
    box-shadow: 0 0 18px rgba(235, 116, 171, 0.75);
  }
  50% {
    background: rgba(13, 13, 13, 0.90);
    border-color: #eb74ab;
    box-shadow: 0 0 10px rgba(255, 176, 0, 0.45);
  }
}
.tcv-swap-overlay {
  position: absolute;
  inset: 0;
  z-index: 45;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: clamp(14px, 4cqi, 48px);
  gap: clamp(8px, 2.2cqi, 26px);
  box-sizing: border-box;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  animation: tcv-swap-flash-bg 0.72s ease-in-out infinite;
}
.tcv-swap-kicker {
  font-family: 'Montserrat', system-ui, -apple-system, sans-serif;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  line-height: 0.94;
  font-size: clamp(32px, 13cqi, 150px);
  max-width: 98%;
  word-break: break-word;
  animation: tcv-swap-flash-text 0.72s ease-in-out infinite;
}
.tcv-swap-rig {
  font-family: 'Montserrat', system-ui, -apple-system, sans-serif;
  font-weight: 900;
  line-height: 1.04;
  font-size: clamp(22px, 8.5cqi, 96px);
  color: #ffffff;
  max-width: 96%;
  word-break: break-word;
  text-shadow: 0 4px 24px rgba(0, 0, 0, 0.92);
}
.tcv-swap-tuning {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 900;
  line-height: 1.12;
  font-size: clamp(16px, 5cqi, 56px);
  padding: clamp(6px, 1.4cqi, 16px) clamp(14px, 3cqi, 38px);
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.82);
  border: 3px solid #4ce0e4;
  color: #4ce0e4;
  max-width: 96%;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.65);
}
.tcv-swap-note {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 700;
  line-height: 1.25;
  font-size: clamp(13px, 2.8cqi, 32px);
  color: rgba(255, 255, 255, 0.94);
  max-width: 92%;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.85);
}
.tcv-swap-dismiss {
  margin-top: clamp(4px, 1.4cqi, 16px);
  padding: clamp(8px, 1.4cqi, 16px) clamp(18px, 3cqi, 36px);
  border-radius: 999px;
  background: rgba(13, 13, 13, 0.86);
  border: 2px solid rgba(255, 255, 255, 0.88);
  color: #ffffff;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 800;
  font-size: clamp(11px, 2cqi, 20px);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.6);
}
.tcv-float-bl.tcv-swap-pill-flash {
  cursor: pointer;
  animation: tcv-swap-pill-pulse 0.85s ease-in-out infinite;
}
.tcv-root.tcv-chrome-dim .tcv-float-bl.tcv-swap-pill-flash {
  opacity: 0.95;
}
@media (max-width: 640px) {
  .tcv-float-tl { max-width: calc(100% - 16px); }
  .tcv-float-tr { top: auto; bottom: 8px; right: 8px; }
  .tcv-float-br { bottom: 48px; right: 8px; }
  .tcv-float-bl { bottom: 48px; left: 8px; }
  .tcv-meta { display: none; }
  .tcv-edge-btn { width: 32px; height: 46px; font-size: 17px; }
}
`;
    document.head.appendChild(st);
  }

  function create(containerOrId, options = {}) {
    const TM = global.TooginMusic;
    const el = typeof containerOrId === "string"
      ? document.getElementById(containerOrId)
      : containerOrId;
    if (!el || !TM) throw new Error("TooginChartViewer: missing container or TooginMusic.");

    ensureViewerStyles();

    const state = {
      song: null,
      prevSong: null,
      instruments: [],
      isStandby: false,
      canPersistRotation: Boolean(options.canPersistRotation),
      sb: options.sb || null,
      viewMode: options.defaultViewMode || TM.getChartViewMode() || "picture",
      fitMode: options.defaultFitMode || "fit", // "fit" (100% visible) | "fill" (width-fill + scroll)
      chromeDim: false,
      swapDismissed: false,
      lockedSlot: options.lockedSlot || null,
      slotOverride: options.lockedSlot || null,
      transpose: 0,
      textZoom: loadTextZoom(),
      localRotations: {},
      rotSaveSeq: {},
      compact: Boolean(options.compact),
      modal: Boolean(options.modal),
      modalTitle: options.modalTitle || "",
      modalMeta: options.modalMeta || "",
      onClose: typeof options.onClose === "function" ? options.onClose : null,
      onRotateSaved: typeof options.onRotateSaved === "function" ? options.onRotateSaved : null,
      onToast: typeof options.onToast === "function" ? options.onToast : null,
      _ro: null,
    };

    const esc = (v) => TM.escapeHtml(v);
    const notify = (msg, isErr = false) => { if (state.onToast) state.onToast(msg, isErr); };

    function disconnectObserver() {
      if (state._ro) {
        try { state._ro.disconnect(); } catch (_e) {}
        state._ro = null;
      }
    }

    function getActiveChart() {
      const s = state.song;
      if (!s) return null;
      if (state.slotOverride === "bass") {
        return {
          slot: "bass", label: "Bass",
          chartText: s.bass_chart_text || "", chartUrl: s.bass_chart_url || "",
          chartRotation: Number(s.bass_chart_rotation || 0),
          rotationColumn: "bass_chart_rotation", isFallback: false
        };
      }
      if (state.slotOverride === "lead_guitar") {
        const hasLead = Boolean(
          (s.lead_guitar_chart_url && String(s.lead_guitar_chart_url).trim()) ||
          (s.lead_guitar_chart_text && String(s.lead_guitar_chart_text).trim())
        );
        if (hasLead) {
          return {
            slot: "lead_guitar", label: "Lead",
            chartText: s.lead_guitar_chart_text || "", chartUrl: s.lead_guitar_chart_url || "",
            chartRotation: Number(s.lead_guitar_chart_rotation || 0),
            rotationColumn: "lead_guitar_chart_rotation", isFallback: false
          };
        }
        if (state.lockedSlot === "lead_guitar") {
          return {
            slot: "lead_guitar", label: "Lead",
            chartText: s.guitar_chart_text || "", chartUrl: s.guitar_chart_url || "",
            chartRotation: Number(s.guitar_chart_rotation || 0),
            rotationColumn: "guitar_chart_rotation", isFallback: true
          };
        }
      }
      if (state.slotOverride === "guitar") {
        return {
          slot: "guitar", label: "Guitar",
          chartText: s.guitar_chart_text || "", chartUrl: s.guitar_chart_url || "",
          chartRotation: Number(s.guitar_chart_rotation || 0),
          rotationColumn: "guitar_chart_rotation", isFallback: false
        };
      }
      const res = TM.resolveChartForInstrument(s, TM.getInstrumentType());
      if (!res) return null;
      return Object.assign({}, res, {
        label: res.slot === "bass" ? "Bass" : res.slot === "lead_guitar" ? "Lead" : "Guitar"
      });
    }

    function getEffectiveRotation(song, chart) {
      const sid = Number(song.song_id || song.id || 0);
      const key = `${sid}:${chart.slot}`;
      if (state.localRotations[key] !== undefined) return state.localRotations[key];
      const base = Number(chart.chartRotation || 0);
      return [0, 90, 180, 270].includes(base) ? base : 0;
    }

    async function rotateBy(delta) {
      const s = state.song;
      const chart = getActiveChart();
      if (!s || !chart) return;
      const sid = Number(s.song_id || s.id || 0);
      const key = `${sid}:${chart.slot}`;
      const next = (getEffectiveRotation(s, chart) + delta + 360) % 360;
      state.localRotations[key] = next;
      s[chart.rotationColumn] = next;
      render();

      if (state.canPersistRotation && state.sb && sid > 0) {
        const rseq = (state.rotSaveSeq[key] || 0) + 1;
        state.rotSaveSeq[key] = rseq;
        await new Promise((r) => setTimeout(r, 240));
        if (state.rotSaveSeq[key] !== rseq) return;
        try {
          const patch = {};
          patch[chart.rotationColumn] = next;
          const { error } = await state.sb.from("toogin_jams").update(patch).eq("id", sid);
          if (state.rotSaveSeq[key] !== rseq) return;
          if (error) notify("Rotation save error: " + error.message, true);
          else {
            notify(`Saved ${chart.label} rotation: ${next}\u00B0`);
            if (state.onRotateSaved) state.onRotateSaved(sid, chart.rotationColumn, next);
          }
        } catch (err) {
          notify("Rotation save error: " + (err.message || err), true);
        }
      }
    }

    function buildInstrumentCueFloatHtml() {
      const s = state.song;
      if (!s) return "";
      const activeChart = getActiveChart();
      const slot = activeChart ? activeChart.slot : (state.lockedSlot || state.slotOverride || "");
      const role = slot === "bass"
        ? "Bass"
        : slot === "lead_guitar"
          ? "Lead Guitar"
          : slot === "guitar"
            ? "Guitar"
            : TM.getInstrumentType();
      const curTuning = String(s.tuning_offset || "E Half Step").trim();
      const prevTuning = state.prevSong ? String(state.prevSong.tuning_offset || "E Half Step").trim() : "";
      const tuningChanged = Boolean(state.prevSong && prevTuning && curTuning.toLowerCase() !== prevTuning.toLowerCase());

      const match = TM.matchInstrumentForSong(state.instruments, role, curTuning);
      const prevMatch = state.prevSong
        ? TM.matchInstrumentForSong(state.instruments, role, prevTuning)
        : null;
      const rigSwap = Boolean(
        match && match.instrument && prevMatch && prevMatch.instrument &&
        (prevMatch.instrument.instrument_id !== match.instrument.instrument_id ||
          String(prevMatch.tuning || "").toLowerCase() !== String(match.tuning || "").toLowerCase())
      );
      const isStringChart = (slot === "bass" || slot === "guitar" || slot === "lead_guitar" ||
        role === "Bass" || role === "Guitar" || role === "Lead Guitar");
      const swapNeeded = rigSwap || (isStringChart && tuningChanged);

      if (!swapNeeded && !((state.isStandby || state.modal) && match && match.instrument)) return "";

      const inst = match && match.instrument ? match.instrument : null;
      const isSec = Boolean(match && match.matchType === "secondary");
      const instNoun = (slot === "bass" || role === "Bass")
        ? "BASS"
        : (slot === "lead_guitar" || role === "Lead Guitar")
          ? "LEAD GUITAR"
          : "GUITAR";
      const badgeLabel = swapNeeded ? `SWAP ${instNoun}!` : isSec ? `ALT ${instNoun}` : `PICK UP ${instNoun}`;
      const borderCol = swapNeeded ? "rgba(235,116,171,0.92)" : isSec ? "rgba(255,176,0,0.8)" : "rgba(76,224,228,0.65)";
      const badgeBg = swapNeeded ? "rgba(235,116,171,0.28)" : "rgba(76,224,228,0.18)";
      const badgeCol = swapNeeded ? "#eb74ab" : "#4ce0e4";

      const targetTuning = (match && match.tuning) || curTuning;
      const headline = inst
        ? esc(inst.instrument_description)
        : esc(`Switch ${instNoun.toLowerCase()} for ${curTuning}`);
      const tuningTransition = prevTuning && prevTuning.toLowerCase() !== String(targetTuning).toLowerCase()
        ? `${prevTuning} → ${targetTuning}`
        : String(targetTuning);
      const subInstruction = swapNeeded
        ? (inst
            ? `Tuning changed (${prevTuning || "prev"} -> ${curTuning}). Switch to ${inst.instrument_description}${match.note ? " • " + match.note : ""}`
            : `Tuning changed (${prevTuning || "prev"} -> ${curTuning}). Change ${instNoun.toLowerCase()} before downbeat!`)
        : (match && match.note ? match.note : "");

      if (swapNeeded && !state.swapDismissed) {
        return `<div class="tcv-swap-overlay" data-cv-swap-dismiss role="alert" aria-live="assertive" title="Tap anywhere to dismiss and show chart">
          <div class="tcv-swap-kicker">${esc(badgeLabel)}</div>
          <div class="tcv-swap-rig">${headline}</div>
          <div class="tcv-swap-tuning">${esc(tuningTransition)}</div>
          ${match && match.note ? `<div class="tcv-swap-note">${esc(match.note)}</div>` : ""}
          <div class="tcv-swap-dismiss">TAP ANYWHERE TO DISMISS &amp; SHOW CHART</div>
        </div>`;
      }

      if (swapNeeded) {
        return `<div class="tcv-float tcv-float-bl tcv-swap-pill-flash" data-cv-swap-reopen title="Tap to expand swap alert" style="border-color:${borderCol};flex-direction:column;align-items:flex-start;gap:2px;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;">
            <span class="tcv-cue-badge" style="background:#ffb000;color:#0d0d0d;font-size:10px;">${esc(badgeLabel)}</span>
            <strong style="color:#fff;">${headline}</strong>
            <span style="color:#ffb000;font-family:monospace;font-weight:800;">${esc(targetTuning)}</span>
          </div>
          ${subInstruction ? `<div style="font-size:10px;font-family:monospace;color:rgba(255,255,255,0.92);">${esc(subInstruction)}</div>` : ""}
        </div>`;
      }

      return `<div class="tcv-float tcv-float-bl" style="border-color:${borderCol};flex-direction:column;align-items:flex-start;gap:2px;">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11px;">
          <span class="tcv-cue-badge" style="background:${badgeBg};color:${badgeCol};">${esc(badgeLabel)}</span>
          <strong style="color:#fff;">${headline}</strong>
          <span style="color:#ffb000;font-family:monospace;font-weight:700;">${esc(targetTuning)}</span>
        </div>
        ${subInstruction ? `<div style="font-size:10px;font-family:monospace;color:rgba(244,244,245,0.88);">${esc(subInstruction)}</div>` : ""}
      </div>`;
    }

    function applyRotatedSizing(stageEl, boxEl, imgEl, rot) {
      if (!stageEl || !boxEl || !imgEl) return;
      const sw = stageEl.clientWidth;
      const sh = stageEl.clientHeight;
      if (sw < 20 || sh < 20) return;

      const nw = imgEl.naturalWidth || 1000;
      const nh = imgEl.naturalHeight || 1400;
      const sideways = rot === 90 || rot === 270;
      const visW0 = sideways ? nh : nw;
      const visH0 = sideways ? nw : nh;

      let scale = 1;
      if (state.fitMode === "fill") {
        // Fill 100% of modal width (scrollable vertically for dense/tall charts)
        scale = Math.max(0.1, (sw - 4) / visW0);
      } else {
        // Fit 100% of the paper cleanly edge-to-edge inside modal/panel
        scale = Math.min(sw / visW0, sh / visH0);
      }

      const drawW = Math.max(40, Math.floor(nw * scale));
      const drawH = Math.max(40, Math.floor(nh * scale));
      const boxW = sideways ? drawH : drawW;
      const boxH = sideways ? drawW : drawH;

      boxEl.style.width = boxW + "px";
      boxEl.style.height = boxH + "px";
      imgEl.style.width = drawW + "px";
      imgEl.style.height = drawH + "px";
      imgEl.style.transform = rot ? `rotate(${rot}deg)` : "none";
    }

    function computeTitleAndMeta(s) {
      const title = state.modalTitle || `${s.song_name || "Untitled"}${s.artist ? " — " + s.artist : ""}`;
      if (state.modalMeta) return { title, meta: state.modalMeta };
      const parts = [];
      if (s.jamzone_chart_mapping_key) parts.push(`JZ ${TM.formatJamzoneKey(s.jamzone_chart_mapping_key)}`);
      if (s.tuning_offset) parts.push(s.tuning_offset);
      if (s.bpm != null) parts.push(`${Math.round(Number(s.bpm))} BPM`);
      return { title, meta: parts.join(" · ") };
    }

    function render() {
      const prevScrollTop = el.querySelector("[data-cv-text-stage]")?.scrollTop || 0;
      disconnectObserver();
      const s = state.song;
      if (!s) {
        el.innerHTML = `<div class="tcv-root ${state.modal ? "tcv-modal" : state.compact ? "tcv-compact" : "tcv-inline"}"><div class="tcv-empty">Standing by — no song loaded in chart viewer.</div></div>`;
        return;
      }

      const chart = getActiveChart();
      const safeUrl = TM.sanitizeChartUrl(chart.chartUrl);
      const hasPic = Boolean(safeUrl);
      const hasTxt = Boolean(chart.chartText && String(chart.chartText).trim());
      const rot = getEffectiveRotation(s, chart);
      const activeMode = state.viewMode === "text" ? "text" : "picture";
      const { title, meta } = computeTitleAndMeta(s);

      const rootClasses = [
        "tcv-root",
        state.modal ? "tcv-modal" : state.compact ? "tcv-compact" : "tcv-inline",
        state.chromeDim ? "tcv-chrome-dim" : ""
      ].filter(Boolean).join(" ");

      const showTitlePill = state.modal || !state.compact;
      const topLeftHtml = showTitlePill
        ? `<div class="tcv-float tcv-float-tl">
            <div class="tcv-title-wrap">
              <span class="tcv-pill-btn active-cyan" style="cursor:default;pointer-events:none;">${esc(chart.label)}${chart.isFallback ? "*" : ""}</span>
              <span class="tcv-title" title="${esc(title)}">${esc(title)}</span>
              ${meta ? `<span class="tcv-meta">${esc(meta)}</span>` : ""}
            </div>
          </div>`
        : `<div class="tcv-float tcv-float-tl" style="padding:3px 6px;">
            <span class="tcv-pill-btn active-cyan" style="cursor:default;pointer-events:none;">${esc(chart.label)}${chart.isFallback ? "*" : ""}</span>
            <span class="tcv-meta">${rot}\u00B0</span>
          </div>`;

      const topRightHtml = `<div class="tcv-float tcv-float-tr">
        <button type="button" data-cv-mode="picture" class="tcv-pill-btn ${activeMode === "picture" ? "active-cyan" : ""}" title="Picture Chart">Pic</button>
        <button type="button" data-cv-mode="text" class="tcv-pill-btn ${activeMode === "text" ? "active-pink" : ""}" title="Text Chart">Txt</button>
        ${activeMode === "picture" && hasPic ? `<button type="button" data-cv-fit class="tcv-pill-btn ${state.fitMode === "fill" ? "active-pink" : ""}" title="Toggle Fit Entire Page vs Fill Width">${state.fitMode === "fill" ? "Fill" : "Fit"}</button>` : ""}
        <span class="tcv-sep"></span>
        <button type="button" data-cv-slot="auto" class="tcv-pill-btn ${state.slotOverride === null ? "active-cyan" : ""}" title="Auto Slot">A</button>
        <button type="button" data-cv-slot="guitar" class="tcv-pill-btn ${state.slotOverride === "guitar" ? "active-cyan" : ""}" title="Guitar Chart">G</button>
        <button type="button" data-cv-slot="lead_guitar" class="tcv-pill-btn ${state.slotOverride === "lead_guitar" ? "active-cyan" : ""}" title="Lead Guitar Chart">L</button>
        <button type="button" data-cv-slot="bass" class="tcv-pill-btn ${state.slotOverride === "bass" ? "active-pink" : ""}" title="Bass Chart">B</button>
        ${activeMode === "picture" && hasPic ? `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer" class="tcv-pill-btn" title="Open Raw Image">&#8599;</a>` : ""}
        ${state.onClose ? `<button type="button" data-cv-close class="tcv-pill-btn close-btn" title="Close (Esc)">&#10005;</button>` : ""}
      </div>`;

      let stageHtml = "";
      let extraControlsHtml = "";

      if (activeMode === "picture") {
        if (hasPic) {
          stageHtml = `<div data-cv-stage class="tcv-stage ${state.fitMode === "fill" ? "tcv-fill" : ""}" title="Tap chart to fade/show floating controls">
            <div data-cv-rot-box class="tcv-rot-box">
              <img data-cv-img class="tcv-img" src="${esc(safeUrl)}" alt="${esc(chart.label)}" />
            </div>
          </div>`;
          extraControlsHtml = `
            <button type="button" data-cv-rot="-90" class="tcv-edge-btn tcv-edge-left" title="Rotate Left 90\u00B0 (${rot}\u00B0)" aria-label="Rotate Left 90 degrees">&#8634;</button>
            <button type="button" data-cv-rot="90" class="tcv-edge-btn tcv-edge-right" title="Rotate Right 90\u00B0 (${rot}\u00B0)" aria-label="Rotate Right 90 degrees">&#8635;</button>
            <div class="tcv-float tcv-float-br" style="padding:3px 8px;font-size:10px;font-family:monospace;color:rgba(244,244,245,0.72);">
              ${rot}\u00B0${state.canPersistRotation ? " · auto-save" : ""}
            </div>`;
        } else {
          stageHtml = `<div class="tcv-empty">
            <div>No picture chart scan stored for ${esc(chart.label)}.</div>
            ${hasTxt ? `<button type="button" data-cv-mode="text" class="tcv-pill-btn active-pink" style="padding:6px 14px;font-size:12px;">Switch to Text Chart</button>` : ""}
          </div>`;
        }
      } else {
        stageHtml = `<div data-cv-text-stage class="tcv-text-stage"><div data-cv-text-zoom style="font-size:calc(14px * ${state.textZoom});line-height:1.45;">${TM.renderChartHtml(chart.chartText, state.transpose)}</div></div>`;
        extraControlsHtml = `<div class="tcv-float tcv-float-br">
          <button type="button" data-cv-zoom="-0.15" class="tcv-pill-btn" title="Zoom out text chart">A-</button>
          <button type="button" data-cv-zoom="reset" class="tcv-pill-btn" title="Reset text zoom to 100%" style="color:#ffb000;min-width:42px;">${Math.round(state.textZoom * 100)}%</button>
          <button type="button" data-cv-zoom="0.15" class="tcv-pill-btn" title="Zoom in text chart">A+</button>
          <span style="opacity:0.3;padding:0 2px;">|</span>
          <button type="button" data-cv-tr="-1" class="tcv-pill-btn">-1</button>
          <span style="padding:0 5px;font-family:monospace;font-size:11px;font-weight:800;color:#4ce0e4;">${state.transpose > 0 ? "+" : ""}${state.transpose}</span>
          <button type="button" data-cv-tr="1" class="tcv-pill-btn">+1</button>
          <button type="button" data-cv-tr="0" class="tcv-pill-btn">0</button>
        </div>`;
      }

      el.innerHTML = `<div class="${rootClasses}" data-cv-root>
        ${stageHtml}
        ${topLeftHtml}
        ${topRightHtml}
        ${extraControlsHtml}
        ${buildInstrumentCueFloatHtml()}
      </div>`;

      const rootEl = el.querySelector("[data-cv-root]");
      const stageEl = el.querySelector("[data-cv-stage]");
      const boxEl = el.querySelector("[data-cv-rot-box]");
      const imgEl = el.querySelector("[data-cv-img]");

      if (stageEl && boxEl && imgEl) {
        const refit = () => applyRotatedSizing(stageEl, boxEl, imgEl, rot);
        imgEl.addEventListener("load", refit);
        if (imgEl.complete && imgEl.naturalWidth > 0) {
          refit();
        }
        requestAnimationFrame(refit);
        if (typeof global.ResizeObserver === "function") {
          state._ro = new global.ResizeObserver(refit);
          state._ro.observe(stageEl);
        }
        stageEl.addEventListener("click", (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest(".tcv-float, .tcv-edge-btn, button, a")) return;
          state.chromeDim = !state.chromeDim;
          if (rootEl) rootEl.classList.toggle("tcv-chrome-dim", state.chromeDim);
        });
      }

      el.querySelectorAll("[data-cv-mode]").forEach((b) => {
        b.onclick = (ev) => {
          ev.stopPropagation();
          state.viewMode = b.getAttribute("data-cv-mode");
          TM.setChartViewMode(state.viewMode);
          render();
        };
      });
      const fitBtn = el.querySelector("[data-cv-fit]");
      if (fitBtn) {
        fitBtn.onclick = (ev) => {
          ev.stopPropagation();
          state.fitMode = state.fitMode === "fill" ? "fit" : "fill";
          render();
        };
      }
      el.querySelectorAll("[data-cv-slot]").forEach((b) => {
        b.onclick = (ev) => {
          ev.stopPropagation();
          const val = b.getAttribute("data-cv-slot");
          state.slotOverride = val === "auto" ? null : val;
          state.swapDismissed = false;
          render();
        };
      });
      const swapOverlay = el.querySelector("[data-cv-swap-dismiss]");
      if (swapOverlay) {
        swapOverlay.onclick = (ev) => {
          ev.stopPropagation();
          state.swapDismissed = true;
          render();
        };
      }
      const swapReopen = el.querySelector("[data-cv-swap-reopen]");
      if (swapReopen) {
        swapReopen.onclick = (ev) => {
          ev.stopPropagation();
          state.swapDismissed = false;
          render();
        };
      }
      el.querySelectorAll("[data-cv-rot]").forEach((b) => {
        b.onclick = (ev) => {
          ev.stopPropagation();
          rotateBy(parseInt(b.getAttribute("data-cv-rot"), 10));
        };
      });
      el.querySelectorAll("[data-cv-tr]").forEach((b) => {
        b.onclick = (ev) => {
          ev.stopPropagation();
          const d = parseInt(b.getAttribute("data-cv-tr"), 10);
          state.transpose = d === 0 ? 0 : Math.max(-6, Math.min(6, state.transpose + d));
          render();
        };
      });
      el.querySelectorAll("[data-cv-zoom]").forEach((b) => {
        b.onclick = (ev) => {
          ev.stopPropagation();
          const raw = b.getAttribute("data-cv-zoom");
          if (raw === "reset") {
            state.textZoom = 1;
          } else {
            const delta = parseFloat(raw);
            state.textZoom = Math.round(Math.max(0.6, Math.min(2.4, state.textZoom + delta)) * 100) / 100;
          }
          saveTextZoom(state.textZoom);
          render();
        };
      });
      const textStageEl = el.querySelector("[data-cv-text-stage]");
      if (textStageEl) {
        if (prevScrollTop > 0) textStageEl.scrollTop = prevScrollTop;
        textStageEl.addEventListener("wheel", (ev) => {
          if (!ev.ctrlKey) return;
          ev.preventDefault();
          const step = ev.deltaY < 0 ? 0.1 : -0.1;
          state.textZoom = Math.round(Math.max(0.6, Math.min(2.4, state.textZoom + step)) * 100) / 100;
          saveTextZoom(state.textZoom);
          const zw = textStageEl.querySelector("[data-cv-text-zoom]");
          if (zw) zw.style.fontSize = `calc(14px * ${state.textZoom})`;
          const pctBtn = el.querySelector('[data-cv-zoom="reset"]');
          if (pctBtn) pctBtn.textContent = `${Math.round(state.textZoom * 100)}%`;
        }, { passive: false });
      }
      const closeBtn = el.querySelector("[data-cv-close]");
      if (closeBtn && state.onClose) {
        closeBtn.onclick = (ev) => {
          ev.stopPropagation();
          state.onClose();
        };
      }
    }

    function setSong(song, opts = {}) {
      if (state.song && song && Number(state.song.song_id || state.song.id) !== Number(song.song_id || song.id)) {
        state.prevSong = state.song;
        state.transpose = 0;
        state.chromeDim = false;
        state.swapDismissed = false;
      }
      if (opts.prevSong !== undefined) {
        state.prevSong = opts.prevSong;
        state.swapDismissed = false;
      }
      if (opts.isStandby !== undefined) state.isStandby = Boolean(opts.isStandby);
      if (opts.instruments !== undefined) state.instruments = Array.isArray(opts.instruments) ? opts.instruments : [];
      if (opts.modalTitle !== undefined) state.modalTitle = opts.modalTitle;
      if (opts.modalMeta !== undefined) state.modalMeta = opts.modalMeta;
      state.song = song || null;
      render();
    }

    return {
      render,
      setSong,
      destroy: disconnectObserver,
      setInstruments(list) { state.instruments = Array.isArray(list) ? list : []; render(); },
      setStandby(flag) { state.isStandby = Boolean(flag); render(); },
      setCanPersist(flag, sbClient) { state.canPersistRotation = Boolean(flag); if (sbClient) state.sb = sbClient; render(); },
      rotateBy,
      getViewMode: () => state.viewMode,
      setViewMode(m) { state.viewMode = m === "text" ? "text" : "picture"; render(); }
    };
  }

  global.TooginChartViewer = { create };
})(window);
