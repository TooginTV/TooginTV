/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/chart-viewer.js
Version: 4.2.1
Role: Standalone modular Chord Chart & Instrument Cue Viewer component.
      - Defaults every user to Picture chart mode with 1-click Picture / Text toggle.
      - Zero black sidebars: wraps scan image tightly and floats semi-transparent
        left/right rotate buttons directly over the image edges (persisting
        90-degree rotations to toogin_jams for authenticated Band/Admin users).
      - Auto-selects Bass / Lead Guitar / Rhythm Guitar charts from Gear
        instrument_type with automatic fallback to guitar_chart_* if absent.
      - Shows Standby / Swap Instrument Cue banner matching toogin_band_instruments
        (Primary Tuning first, Secondary Tuning fallback) with tuning notes.
Interactions:
  - Depends on js/toogin-music.js (window.TooginMusic).
  - Mounted by karaoke/tuesday.html, karaoke/queue.html,
    karaoke/obs-stage-4n8v2x6k.html, and js/components/chart-modal.js.
Layout: js/components/chart-viewer.js
================================================================================
*/
(function (global) {
  "use strict";

  function create(containerOrId, options = {}) {
    const TM = global.TooginMusic;
    const el = typeof containerOrId === "string"
      ? document.getElementById(containerOrId)
      : containerOrId;
    if (!el || !TM) throw new Error("TooginChartViewer: missing container or TooginMusic.");

    const state = {
      song: null,
      prevSong: null,
      instruments: [],
      isStandby: false,
      canPersistRotation: Boolean(options.canPersistRotation),
      sb: options.sb || null,
      viewMode: options.defaultViewMode || TM.getChartViewMode() || "picture",
      slotOverride: null,
      transpose: 0,
      localRotations: {},
      rotSaveSeq: {},
      compact: Boolean(options.compact),
      modal: Boolean(options.modal),
      onRotateSaved: typeof options.onRotateSaved === "function" ? options.onRotateSaved : null,
      onToast: typeof options.onToast === "function" ? options.onToast : null
    };

    const esc = (v) => TM.escapeHtml(v);
    const notify = (msg, isErr = false) => { if (state.onToast) state.onToast(msg, isErr); };

    function getActiveChart() {
      const s = state.song;
      if (!s) return null;
      if (state.slotOverride === "bass") {
        return {
          slot: "bass", label: "Bass Chart",
          chartText: s.bass_chart_text || "", chartUrl: s.bass_chart_url || "",
          chartRotation: Number(s.bass_chart_rotation || 0),
          rotationColumn: "bass_chart_rotation", isFallback: false
        };
      }
      if (state.slotOverride === "lead_guitar") {
        const hasLead = Boolean((s.lead_guitar_chart_url && String(s.lead_guitar_chart_url).trim()) ||
          (s.lead_guitar_chart_text && String(s.lead_guitar_chart_text).trim()));
        if (hasLead) {
          return {
            slot: "lead_guitar", label: "Lead Guitar Chart",
            chartText: s.lead_guitar_chart_text || "", chartUrl: s.lead_guitar_chart_url || "",
            chartRotation: Number(s.lead_guitar_chart_rotation || 0),
            rotationColumn: "lead_guitar_chart_rotation", isFallback: false
          };
        }
      }
      if (state.slotOverride === "guitar") {
        return {
          slot: "guitar", label: "Guitar Chart",
          chartText: s.guitar_chart_text || "", chartUrl: s.guitar_chart_url || "",
          chartRotation: Number(s.guitar_chart_rotation || 0),
          rotationColumn: "guitar_chart_rotation", isFallback: false
        };
      }
      return TM.resolveChartForInstrument(s, TM.getInstrumentType());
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
        await new Promise(r => setTimeout(r, 240));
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

    function buildInstrumentCueHtml() {
      const s = state.song;
      if (!s) return "";
      const role = TM.getInstrumentType();
      const match = TM.matchInstrumentForSong(state.instruments, role, s.tuning_offset || "E Half Step");
      if (!match || !match.instrument) return "";

      const prevMatch = state.prevSong
        ? TM.matchInstrumentForSong(state.instruments, role, state.prevSong.tuning_offset || "E Half Step")
        : null;
      const swapNeeded = Boolean(
        prevMatch && prevMatch.instrument &&
        (prevMatch.instrument.instrument_id !== match.instrument.instrument_id ||
          String(prevMatch.tuning || "").toLowerCase() !== String(match.tuning || "").toLowerCase())
      );
      if (!state.isStandby && !swapNeeded) return "";

      const inst = match.instrument;
      const isSec = match.matchType === "secondary";
      const badgeLabel = swapNeeded ? "SWAP INSTRUMENT" : isSec ? "SECONDARY TUNING" : "RECOMMENDED GEAR";
      const borderCol = swapNeeded ? "rgba(235,116,171,0.75)" : isSec ? "rgba(255,176,0,0.7)" : "rgba(76,224,228,0.65)";

      return `<div class="toogin-subcard p-2 mb-1.5 text-xs" style="border-color:${borderCol};border-left-width:4px;">
        <div class="flex flex-wrap items-center justify-between gap-1.5">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="badge-pill" style="background:${swapNeeded ? "rgba(235,116,171,0.22)" : "rgba(76,224,228,0.18)"};color:${swapNeeded ? "#eb74ab" : "#4ce0e4"};">${esc(badgeLabel)}</span>
            <strong class="text-sm">${esc(inst.instrument_description)}</strong>
            <span class="font-mono opacity-75">(${esc(inst.instrument_id)} &bull; ${esc(role)})</span>
          </div>
          <span class="font-mono font-bold text-[#ffb000]">${esc(match.tuning || s.tuning_offset || "")}</span>
        </div>
        ${match.note ? `<div class="mt-1 font-mono text-[11px] opacity-85">${esc(match.note)}</div>` : ""}
      </div>`;
    }

    function render() {
      const s = state.song;
      if (!s) {
        el.innerHTML = `<div class="text-xs opacity-60 font-mono text-center py-8">Standing by — no song loaded in chart viewer.</div>`;
        return;
      }
      const chart = getActiveChart();
      const safeUrl = TM.sanitizeChartUrl(chart.chartUrl);
      const hasPic = Boolean(safeUrl);
      const hasTxt = Boolean(chart.chartText && String(chart.chartText).trim());
      const rot = getEffectiveRotation(s, chart);
      const activeMode = state.viewMode === "text" ? "text" : "picture";
      const instLabel = TM.getInstrumentType();

      const toolbarHtml = `<div class="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 mb-1.5 border-b border-white/10">
        <div class="flex items-center gap-1.5 flex-wrap">
          <button type="button" data-cv-mode="picture" class="${activeMode === "picture" ? "btn-cyan" : "btn-outline"} py-1 px-2.5 text-[10px]">Picture</button>
          <button type="button" data-cv-mode="text" class="${activeMode === "text" ? "btn-pink" : "btn-outline"} py-1 px-2.5 text-[10px]">Text</button>
          <span class="badge-pill bg-[#4ce0e4]/15 text-[#4ce0e4] border border-[#4ce0e4]/40 font-mono">${esc(chart.label)}</span>
          ${chart.isFallback ? `<span class="text-[10px] font-mono opacity-70">(Fallback)</span>` : ""}
        </div>
        <div class="flex items-center gap-1 text-[10px] font-mono flex-wrap">
          <button type="button" data-cv-slot="auto" class="${state.slotOverride === null ? "btn-cyan" : "btn-outline"} py-0.5 px-2 text-[10px]">Auto</button>
          <button type="button" data-cv-slot="guitar" class="${state.slotOverride === "guitar" ? "btn-cyan" : "btn-outline"} py-0.5 px-2 text-[10px]">Gtr</button>
          <button type="button" data-cv-slot="lead_guitar" class="${state.slotOverride === "lead_guitar" ? "btn-cyan" : "btn-outline"} py-0.5 px-2 text-[10px]">Lead</button>
          <button type="button" data-cv-slot="bass" class="${state.slotOverride === "bass" ? "btn-pink" : "btn-outline"} py-0.5 px-2 text-[10px]">Bass</button>
          ${activeMode === "text" ? `
            <span class="mx-0.5 opacity-40">|</span>
            <button type="button" data-cv-tr="-1" class="btn-outline py-0.5 px-1.5 text-[10px]">-1</button>
            <span class="px-1 font-bold text-[#4ce0e4]">${state.transpose > 0 ? "+" : ""}${state.transpose}</span>
            <button type="button" data-cv-tr="1" class="btn-outline py-0.5 px-1.5 text-[10px]">+1</button>
            <button type="button" data-cv-tr="0" class="btn-outline py-0.5 px-1.5 text-[10px]">0</button>
          ` : `<span class="mx-0.5 opacity-40">|</span><span class="opacity-75">${rot}\u00B0</span>`}
        </div>
      </div>`;

      let bodyHtml = "";
      if (activeMode === "picture") {
        if (hasPic) {
          const isSideways = rot === 90 || rot === 270;
          const stageClass = state.compact
            ? "scan-rot-stage scan-rot-compact"
            : (state.modal ? "scan-rot-stage scan-rot-modal" : "scan-rot-stage");
          const maxImgH = state.compact ? "100%" : (state.modal ? "78vh" : "66vh");
          const imgStyle = isSideways
            ? `transform: rotate(${rot}deg); max-height: ${state.compact ? "100%" : "min(76vw, " + maxImgH + ")"}; max-width: ${maxImgH};`
            : `transform: rotate(${rot}deg); max-height: ${maxImgH}; max-width: 100%;`;
          bodyHtml = `<div class="${stageClass}">
            <div class="scan-rot-img-wrap">
              <button type="button" data-cv-rot="-90" class="scan-rot-btn rot-left" title="Rotate Left 90\u00B0" aria-label="Rotate Left 90 degrees">&#8634;</button>
              <img src="${esc(safeUrl)}" alt="${esc(chart.label)}" style="${imgStyle}" />
              <button type="button" data-cv-rot="90" class="scan-rot-btn rot-right" title="Rotate Right 90\u00B0" aria-label="Rotate Right 90 degrees">&#8635;</button>
            </div>
          </div>
          <div class="flex items-center justify-between text-[11px] font-mono opacity-70 mt-1 px-0.5">
            <span>${rot}\u00B0 ${state.canPersistRotation ? "(auto-saves)" : "(local)"}</span>
            <a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer" class="text-[#4ce0e4] underline">Full Image &#8599;</a>
          </div>`;
        } else {
          bodyHtml = `<div class="toogin-subcard p-4 text-center space-y-2">
            <div class="text-xs font-mono opacity-70">No picture chart scan stored for ${esc(chart.label)}.</div>
            ${hasTxt ? `<button type="button" data-cv-mode="text" class="btn-pink py-1 px-3 text-[11px]">Switch to Text Chart</button>` : ""}
          </div>`;
        }
      } else {
        const txtMaxH = state.compact ? "calc(100% - 46px)" : (state.modal ? "74vh" : "62vh");
        bodyHtml = `<div class="toogin-subcard p-3 overflow-y-auto" style="max-height:${txtMaxH};">${TM.renderChartHtml(chart.chartText, state.transpose)}</div>`;
      }

      el.innerHTML = `<div class="flex flex-col h-full min-h-0">${buildInstrumentCueHtml()}${toolbarHtml}<div class="flex-1 min-h-0 flex flex-col">${bodyHtml}</div></div>`;

      el.querySelectorAll("[data-cv-mode]").forEach(b => {
        b.onclick = () => {
          state.viewMode = b.getAttribute("data-cv-mode");
          TM.setChartViewMode(state.viewMode);
          render();
        };
      });
      el.querySelectorAll("[data-cv-slot]").forEach(b => {
        b.onclick = () => {
          const val = b.getAttribute("data-cv-slot");
          state.slotOverride = val === "auto" ? null : val;
          render();
        };
      });
      el.querySelectorAll("[data-cv-rot]").forEach(b => {
        b.onclick = () => rotateBy(parseInt(b.getAttribute("data-cv-rot"), 10));
      });
      el.querySelectorAll("[data-cv-tr]").forEach(b => {
        b.onclick = () => {
          const d = parseInt(b.getAttribute("data-cv-tr"), 10);
          state.transpose = d === 0 ? 0 : Math.max(-6, Math.min(6, state.transpose + d));
          render();
        };
      });
    }

    function setSong(song, opts = {}) {
      if (state.song && song && Number(state.song.song_id || state.song.id) !== Number(song.song_id || song.id)) {
        state.prevSong = state.song;
        state.transpose = 0;
      }
      if (opts.prevSong !== undefined) state.prevSong = opts.prevSong;
      if (opts.isStandby !== undefined) state.isStandby = Boolean(opts.isStandby);
      if (opts.instruments !== undefined) state.instruments = Array.isArray(opts.instruments) ? opts.instruments : [];
      state.song = song || null;
      render();
    }

    return {
      render,
      setSong,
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
