/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/chart-modal.js
Version: 4.2.1
Role: Standalone Quick-View Chord Chart Modal wrapping TooginChartViewer so
      every page opens a full-bleed Picture-first, rotatable, instrument-aware
      chord modal with floating edge rotate buttons and zero wasted black bars.
Interactions:
  - Depends on js/toogin-music.js and js/components/chart-viewer.js.
  - Exposes window.TooginChartModal.{ensure, open, close}.
Layout: js/components/chart-modal.js
================================================================================
*/
(function (global) {
  "use strict";
  const M = "tooginSharedChartModal";
  let _viewer = null;

  function ensure() {
    let modal = document.getElementById(M);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = M;
    modal.className = "hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-3 overflow-y-auto";
    modal.innerHTML = `<div class="toogin-panel w-full max-w-5xl p-3 sm:p-4 space-y-2 my-auto max-h-[96vh] overflow-y-auto">
      <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div class="min-w-0">
          <h2 id="${M}_title" class="text-sm sm:text-base font-black text-[#4ce0e4] truncate">Chord Chart</h2>
          <p id="${M}_sub" class="text-[11px] opacity-75 font-mono truncate"></p>
        </div>
        <button type="button" id="${M}_close" class="opacity-75 hover:opacity-100 text-sm cursor-pointer px-1.5">&#10005;</button>
      </div>
      <div id="${M}_body"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${M}_close`).onclick = close;
    return modal;
  }

  function open(ctx) {
    if (!ctx || !ctx.song || !global.TooginChartViewer) return;
    const modal = ensure();
    const s = ctx.song;
    const TM = global.TooginMusic;
    document.getElementById(`${M}_title`).textContent = `${s.song_name || "Untitled"} — ${s.artist || ""}`;
    const metaParts = [];
    if (s.jamzone_chart_mapping_key) metaParts.push(`JZ ${TM.formatJamzoneKey(s.jamzone_chart_mapping_key)}`);
    if (s.tuning_offset) metaParts.push(s.tuning_offset);
    if (s.bpm != null) metaParts.push(`${Number(s.bpm)} BPM`);
    document.getElementById(`${M}_sub`).textContent = metaParts.join(" • ");

    _viewer = global.TooginChartViewer.create(`${M}_body`, {
      sb: ctx.sb || (global.getTooginSupabase ? global.getTooginSupabase() : null),
      canPersistRotation: Boolean(ctx.canPersistRotation),
      modal: true,
      onRotateSaved: ctx.onRotateSaved,
      onToast: ctx.onToast
    });
    _viewer.setSong(s, {
      prevSong: ctx.prevSong || null,
      isStandby: Boolean(ctx.isStandby),
      instruments: Array.isArray(ctx.instruments) ? ctx.instruments : []
    });
    modal.classList.remove("hidden");
  }

  function close() {
    const m = document.getElementById(M);
    if (m) m.classList.add("hidden");
  }

  global.TooginChartModal = { ensure, open, close };
})(window);
