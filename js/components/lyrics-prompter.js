/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/lyrics-prompter.js
Version: 4.2.0
Role: Standalone modular Synced LRC Prompter & 4/4 WebAudio Click Transport
      component usable across tuesday.html, queue.html, and the 12x12 Stage HUD.
Interactions:
  - Depends on js/toogin-music.js (createClickEngine, parseLrc, escapeHtml).
  - Supports transport controls, [B] backup vocals in Toogin Pink (#eb74ab),
    4-beat LED indicators, and transparent OBS pass-through mode.
Layout: js/components/lyrics-prompter.js
================================================================================
*/
(function (global) {
  "use strict";

  function create(containerOrId, options = {}) {
    const TM = global.TooginMusic;
    const el = typeof containerOrId === "string"
      ? document.getElementById(containerOrId)
      : containerOrId;
    if (!el || !TM) throw new Error("TooginLyricsPrompter: missing container or TooginMusic.");

    const uid = "lp_" + Math.random().toString(36).slice(2, 8);
    let parsedLrc = [];
    let lyricsRecord = null;
    let bpm = Number(options.bpm || 120);
    let rafId = null;
    let showTransport = options.showTransport !== false;
    let transparent = Boolean(options.transparent);

    const engine = TM.createClickEngine({
      bpm,
      countIn: options.countIn !== false,
      fullClick: Boolean(options.fullClick),
      onCountInBeat(b) {
        flashDot(b, true);
        const cEl = document.getElementById(`${uid}_curr`);
        if (cEl) cEl.innerHTML = `<span class="text-[#eb74ab] text-2xl font-black font-mono">COUNT IN: ${b}</span>`;
      },
      onSongStart() { renderLines(0); },
      onSongBeat(b) { flashDot(b, false); }
    });

    const esc = (v) => TM.escapeHtml(v);
    const fmtClk = (sec) => {
      const s = Math.max(0, Number(sec) || 0);
      return `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;
    };

    function flashDot(beat, isCountIn) {
      for (let i = 1; i <= 4; i++) {
        const d = document.getElementById(`${uid}_dot_${i}`);
        if (!d) continue;
        d.classList.remove("lit", "lit-one");
        if (i === beat) d.classList.add(beat === 1 || isCountIn ? "lit-one" : "lit");
      }
    }

    function mountShell() {
      el.innerHTML = `<div class="flex flex-col h-full gap-2">
        ${showTransport ? `<div class="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" id="${uid}_play" class="btn-pink py-1 px-3 text-[11px]">&#9654; Start</button>
            <button type="button" id="${uid}_reset" class="btn-outline py-1 px-2 text-[11px]">&#9209; Reset</button>
            <button type="button" id="${uid}_back" class="btn-outline py-1 px-2 text-[10px]">-0.5s</button>
            <button type="button" id="${uid}_fwd" class="btn-outline py-1 px-2 text-[10px]">+0.5s</button>
            <span id="${uid}_clock" class="font-mono text-xs font-extrabold text-[#4ce0e4] px-1">00:00.0</span>
          </div>
          <div class="flex items-center gap-2 text-xs">
            <div class="flex items-center gap-1">
              <span id="${uid}_dot_1" class="beat-dot"></span><span id="${uid}_dot_2" class="beat-dot"></span>
              <span id="${uid}_dot_3" class="beat-dot"></span><span id="${uid}_dot_4" class="beat-dot"></span>
            </div>
            <input id="${uid}_bpm" type="number" step="0.5" min="30" max="300" value="${bpm}" class="toogin-input w-16 py-0.5 text-xs font-mono" />
            <label class="flex items-center gap-1 cursor-pointer"><input id="${uid}_ci" type="checkbox" ${options.countIn !== false ? "checked" : ""} class="accent-[#4ce0e4]" />4B</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="${uid}_fc" type="checkbox" ${options.fullClick ? "checked" : ""} class="accent-[#eb74ab]" />Click</label>
          </div>
        </div>` : ""}
        <div id="${uid}_box" class="flex-1 rounded-xl ${transparent ? "bg-transparent border-0" : "bg-[#070709] border border-white/10"} p-4 text-center flex flex-col justify-center gap-2 min-h-[140px]">
          <div id="${uid}_prev" class="text-xs sm:text-sm opacity-50 truncate">&nbsp;</div>
          <div id="${uid}_curr" class="text-lg sm:text-2xl font-black text-white leading-snug"><span class="opacity-45 text-xs font-mono">Waiting for timed lyrics...</span></div>
          <div id="${uid}_next" class="text-sm sm:text-base opacity-70 truncate">&nbsp;</div>
          <div id="${uid}_meta" class="text-[11px] font-mono opacity-55"></div>
        </div>
      </div>`;

      const bind = (id, ev, fn) => { const n = document.getElementById(id); if (n) n.addEventListener(ev, fn); };
      bind(`${uid}_play`, "click", toggle);
      bind(`${uid}_reset`, "click", reset);
      bind(`${uid}_back`, "click", () => nudge(-0.5));
      bind(`${uid}_fwd`, "click", () => nudge(0.5));
      bind(`${uid}_bpm`, "change", (e) => setBpm(e.target.value));
      bind(`${uid}_ci`, "change", (e) => engine.setCountIn(e.target.checked));
      bind(`${uid}_fc`, "change", (e) => engine.setFullClick(e.target.checked));
    }

    function renderLines(sec) {
      const pEl = document.getElementById(`${uid}_prev`);
      const cEl = document.getElementById(`${uid}_curr`);
      const nEl = document.getElementById(`${uid}_next`);
      if (!cEl) return;
      if (!parsedLrc.length) {
        if (pEl) pEl.innerHTML = "&nbsp;";
        cEl.innerHTML = `<span class="opacity-45 text-xs font-mono">No synced LRC lines loaded</span>`;
        if (nEl) nEl.innerHTML = "&nbsp;";
        return;
      }
      const t = sec - (Number(lyricsRecord?.offset_ms || 0) / 1000);
      let idx = -1;
      for (let i = 0; i < parsedLrc.length; i++) {
        if (Number(parsedLrc[i].t) <= t) idx = i; else break;
      }
      const prev = idx > 0 ? parsedLrc[idx - 1] : null;
      const curr = idx >= 0 ? parsedLrc[idx] : null;
      const next = idx + 1 < parsedLrc.length ? parsedLrc[idx + 1] : null;

      if (pEl) pEl.textContent = prev?.text || " ";
      if (!curr) cEl.innerHTML = `<span class="opacity-55 text-sm font-mono">Intro...</span>`;
      else if (!curr.text) cEl.innerHTML = `<span class="opacity-45 text-xs font-mono">&#9834; Instrumental &#9834;</span>`;
      else cEl.innerHTML = curr.backup ? `<span class="text-[#eb74ab]">${esc(curr.text)}</span>` : esc(curr.text);
      if (nEl) nEl.innerHTML = next?.text ? (next.backup ? `<span class="text-[#eb74ab]/80">${esc(next.text)}</span>` : esc(next.text)) : "&nbsp;";
    }

    function stopLoop() { if (rafId) { cancelAnimationFrame(rafId); rafId = null; } }
    function startLoop() {
      stopLoop();
      function tick() {
        if (!engine.isRunning()) return;
        const s = engine.getElapsedSec();
        const clk = document.getElementById(`${uid}_clock`);
        if (clk) clk.textContent = fmtClk(s);
        if (engine.getMode() === "song") renderLines(s);
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }

    function toggle() {
      const running = engine.toggle();
      const btn = document.getElementById(`${uid}_play`);
      if (btn) btn.innerHTML = running ? "&#9208; Pause" : "&#9654; Resume";
      if (running) startLoop(); else stopLoop();
      return running;
    }

    function reset() {
      engine.reset();
      stopLoop();
      const btn = document.getElementById(`${uid}_play`);
      if (btn) btn.innerHTML = "&#9654; Start";
      const clk = document.getElementById(`${uid}_clock`);
      if (clk) clk.textContent = "00:00.0";
      flashDot(0, false);
      renderLines(0);
    }

    function nudge(delta) {
      const s = engine.nudge(delta);
      const clk = document.getElementById(`${uid}_clock`);
      if (clk) clk.textContent = fmtClk(s);
      renderLines(s);
    }

    function setBpm(v) {
      bpm = engine.setBpm(v);
      const inp = document.getElementById(`${uid}_bpm`);
      if (inp) inp.value = bpm;
      return bpm;
    }

    function setLyrics(record, fallbackBpm) {
      lyricsRecord = record || null;
      if (lyricsRecord) {
        parsedLrc = Array.isArray(lyricsRecord.parsed_lines) && lyricsRecord.parsed_lines.length
          ? lyricsRecord.parsed_lines
          : TM.parseLrc(lyricsRecord.raw_lrc || "");
        setBpm(lyricsRecord.bpm_override != null ? Number(lyricsRecord.bpm_override) : (fallbackBpm || 120));
        const meta = document.getElementById(`${uid}_meta`);
        if (meta) meta.textContent = `${parsedLrc.length} LRC lines • ${lyricsRecord.source || "manual"} • offset=${lyricsRecord.offset_ms || 0}ms`;
      } else {
        parsedLrc = [];
        setBpm(fallbackBpm || 120);
        const meta = document.getElementById(`${uid}_meta`);
        if (meta) meta.textContent = "No timed LRC stored for this song.";
      }
      renderLines(engine.getElapsedSec());
    }

    function setTransparent(flag) {
      transparent = Boolean(flag);
      const box = document.getElementById(`${uid}_box`);
      if (box) box.className = `flex-1 rounded-xl ${transparent ? "bg-transparent border-0" : "bg-[#070709] border border-white/10"} p-4 text-center flex flex-col justify-center gap-2 min-h-[140px]`;
    }

    mountShell();
    return {
      toggle, reset, nudge, setBpm, setLyrics, setTransparent,
      isRunning: () => engine.isRunning(),
      getElapsedSec: () => engine.getElapsedSec(),
      destroy() { stopLoop(); engine.reset(); }
    };
  }

  global.TooginLyricsPrompter = { create };
})(window);
