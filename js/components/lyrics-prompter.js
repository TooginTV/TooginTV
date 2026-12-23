/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/lyrics-prompter.js
Version: 4.3.3
Role: Standalone modular Synced LRC Prompter & 4/4 WebAudio Click Transport
      component usable across tuesday.html, queue.html, the 12x12 Stage HUD,
      and standalone TooginLyricsModal.
      - Customizable visible line count (1, 3, 5, 7, 9, or 11 lines) with
        symmetric centered layout (active line locked in the vertical center).
      - Choice between Line-by-Line and Word-by-Word karaoke highlighting:
        uses exact enhanced LRC <mm:ss.xx> word timestamps (or parsed item.words)
        when present, and smoothly interpolates character-weighted word timings
        across standard line-timed LRC tracks.
      - Persists user display preferences in localStorage["toogintv_lyrics_prefs_v4"].
Interactions:
  - Depends on js/toogin-music.js (createClickEngine, parseLrc, escapeHtml).
  - Supports transport controls, [B] backup vocals in Toogin Pink (#eb74ab),
    4-beat LED indicators, and transparent OBS pass-through mode.
Layout: js/components/lyrics-prompter.js
================================================================================
*/
(function (global) {
  "use strict";

  const PREF_KEY = "toogintv_lyrics_prefs_v4";

  function ensurePrompterStyles() {
    if (document.getElementById("toogin-lp-v432-style")) return;
    const st = document.createElement("style");
    st.id = "toogin-lp-v432-style";
    st.textContent = `
.tlp-box {
  container-type: size;
  width: 100%;
  min-height: 0 !important;
  box-sizing: border-box;
}
.tlp-stage {
  width: 100%;
  margin: auto 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(3px, min(0.7cqi, 2cqh), 14px);
}
.tlp-line-active {
  width: 100%;
  max-width: 100%;
  font-weight: 900;
  line-height: 1.15;
  padding: clamp(3px, min(0.6cqi, 1.5cqh), 12px) clamp(6px, 1.1cqi, 20px);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.06);
  font-size: clamp(20px, min(5.8cqi, 22cqh), 128px);
  white-space: normal;
  word-break: break-word;
}
.tlp-line-neighbor {
  width: 100%;
  max-width: 100%;
  font-weight: 600;
  line-height: 1.18;
  padding: 0 clamp(6px, 1.0cqi, 18px);
  font-size: clamp(14px, min(3.6cqi, 13cqh), 76px);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.tlp-stage.tlp-lines-1 .tlp-line-active { font-size: clamp(24px, min(7.2cqi, 42cqh), 160px); line-height: 1.12; }
.tlp-stage.tlp-lines-5 .tlp-line-active { font-size: clamp(18px, min(4.6cqi, 15cqh), 96px); }
.tlp-stage.tlp-lines-5 .tlp-line-neighbor { font-size: clamp(13px, min(2.9cqi, 9.5cqh), 56px); }
.tlp-stage.tlp-dense .tlp-line-active { font-size: clamp(15px, min(3.5cqi, 11cqh), 68px); }
.tlp-stage.tlp-dense .tlp-line-neighbor { font-size: clamp(12px, min(2.2cqi, 7cqh), 42px); }
.tlp-intro {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #4ce0e4;
  opacity: 0.82;
  font-size: clamp(18px, min(4.4cqi, 24cqh), 84px);
}
.tlp-countin {
  color: #eb74ab;
  font-weight: 900;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  padding: 10px 0;
  font-size: clamp(28px, min(7.5cqi, 40cqh), 150px);
}
`;
    document.head.appendChild(st);
  }

  const VALID_COUNTS = [1, 3, 5, 7, 9, 11];

  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
      const lines = VALID_COUNTS.includes(Number(raw.visibleLines)) ? Number(raw.visibleLines) : 3;
      const mode = raw.highlightMode === "word" ? "word" : "line";
      return { visibleLines: lines, highlightMode: mode };
    } catch (_) {
      return { visibleLines: 3, highlightMode: "line" };
    }
  }

  function savePrefs(p) {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({
        visibleLines: VALID_COUNTS.includes(Number(p.visibleLines)) ? Number(p.visibleLines) : 3,
        highlightMode: p.highlightMode === "word" ? "word" : "line"
      }));
    } catch (_) {}
  }

  function parseEnhancedWords(rawLineText, baseSec) {
    // Detects enhanced LRC word tags like: <00:12.40>Hello <00:12.90>world
    const tagRe = /<(\d{1,2}):(\d{2}(?:\.\d{1,3})?)>/g;
    if (!tagRe.test(rawLineText)) return null;
    tagRe.lastIndex = 0;
    const words = [];
    let lastEnd = 0;
    let curT = baseSec;
    let m;
    while ((m = tagRe.exec(rawLineText)) !== null) {
      const before = rawLineText.slice(lastEnd, m.index).trim();
      if (before) {
        before.split(/\s+/).forEach(tok => { if (tok) words.push({ t: curT, w: tok }); });
      }
      curT = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
      lastEnd = m.index + m[0].length;
    }
    const tail = rawLineText.slice(lastEnd).trim();
    if (tail) {
      tail.split(/\s+/).forEach(tok => { if (tok) words.push({ t: curT, w: tok }); });
    }
    return words.length ? words : null;
  }

  function enrichParsedLines(lines, rawLrc) {
    // Also map raw_lrc lines by timestamp so enhanced <mm:ss.xx> tags are preserved
    const rawWordMap = new Map();
    if (rawLrc && /<\d{1,2}:\d{2}/.test(rawLrc)) {
      const lrcRe = /\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]/g;
      String(rawLrc).split(/\r?\n/).forEach(ln => {
        const times = [];
        let m;
        lrcRe.lastIndex = 0;
        while ((m = lrcRe.exec(ln)) !== null) {
          times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2]));
        }
        if (!times.length) return;
        const body = ln.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, "").trim();
        const cleaned = body.replace(/^\[B\]\s*/i, "");
        times.forEach(t => {
          const w = parseEnhancedWords(cleaned, t);
          if (w) rawWordMap.set(t.toFixed(2), w);
        });
      });
    }

    return (Array.isArray(lines) ? lines : []).map(item => {
      const t = Number(item.t || 0);
      const rawText = String(item.text || "");
      const cleanText = rawText.replace(/<\d{1,2}:\d{2}(?:\.\d{1,3})?>/g, "").replace(/\s+/g, " ").trim();
      let words = Array.isArray(item.words) && item.words.length
        ? item.words.map(x => ({ t: Number(x.t ?? x.start ?? t), w: String(x.w ?? x.word ?? x.text ?? "") })).filter(x => x.w)
        : (parseEnhancedWords(rawText, t) || rawWordMap.get(t.toFixed(2)) || null);
      return { t, text: cleanText, backup: Boolean(item.backup), words };
    });
  }

  function create(containerOrId, options = {}) {
    const TM = global.TooginMusic;
    const el = typeof containerOrId === "string"
      ? document.getElementById(containerOrId)
      : containerOrId;
    if (!el || !TM) throw new Error("TooginLyricsPrompter: missing container or TooginMusic.");

    const uid = "lp_" + Math.random().toString(36).slice(2, 8);
    const saved = loadPrefs();
    let parsedLrc = [];
    let lyricsRecord = null;
    let bpm = Number(options.bpm || 120);
    let rafId = null;
    let showTransport = options.showTransport !== false;
    let transparent = Boolean(options.transparent);
    let visibleLines = VALID_COUNTS.includes(Number(options.visibleLines)) ? Number(options.visibleLines) : saved.visibleLines;
    let highlightMode = options.highlightMode === "word" || options.highlightMode === "line" ? options.highlightMode : saved.highlightMode;
    let countInBanner = null;

    const engine = TM.createClickEngine({
      bpm,
      countIn: options.countIn !== false,
      fullClick: Boolean(options.fullClick),
      onCountInBeat(b) {
        flashDot(b, true);
        countInBanner = b;
        renderLines(0);
      },
      onSongStart() {
        countInBanner = null;
        renderLines(0);
      },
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

    function updateModeButtons() {
      const bLine = document.getElementById(`${uid}_mLine`);
      const bWord = document.getElementById(`${uid}_mWord`);
      const sel = document.getElementById(`${uid}_lines`);
      if (bLine) bLine.className = highlightMode === "line" ? "btn-cyan py-0.5 px-2 text-[10px]" : "btn-outline py-0.5 px-2 text-[10px]";
      if (bWord) bWord.className = highlightMode === "word" ? "btn-pink py-0.5 px-2 text-[10px]" : "btn-outline py-0.5 px-2 text-[10px]";
      if (sel) sel.value = String(visibleLines);
    }

    function setVisibleLines(n) {
      const num = parseInt(n, 10);
      visibleLines = VALID_COUNTS.includes(num) ? num : 3;
      savePrefs({ visibleLines, highlightMode });
      updateModeButtons();
      renderLines(engine.getElapsedSec());
    }

    function setHighlightMode(mode) {
      highlightMode = mode === "word" ? "word" : "line";
      savePrefs({ visibleLines, highlightMode });
      updateModeButtons();
      renderLines(engine.getElapsedSec());
    }

    function mountShell() {
      ensurePrompterStyles();
      const lineOpts = VALID_COUNTS.map(n => `<option value="${n}" ${n === visibleLines ? "selected" : ""}>${n} ${n === 1 ? "line" : "lines"}</option>`).join("");
      el.innerHTML = `<div class="flex flex-col h-full gap-2 min-h-0">
        ${showTransport ? `<div class="tlp-transport flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" id="${uid}_play" class="btn-pink py-1 px-3 text-[11px]">&#9654; Start</button>
            <button type="button" id="${uid}_reset" class="btn-outline py-1 px-2 text-[11px]">&#9209; Reset</button>
            <button type="button" id="${uid}_back" class="btn-outline py-1 px-2 text-[10px]">-0.5s</button>
            <button type="button" id="${uid}_fwd" class="btn-outline py-1 px-2 text-[10px]">+0.5s</button>
            <span id="${uid}_clock" class="font-mono text-xs font-extrabold text-[#4ce0e4] px-1">00:00.0</span>
          </div>
          <div class="flex items-center gap-2 text-xs flex-wrap">
            <div class="flex items-center gap-1">
              <span id="${uid}_dot_1" class="beat-dot"></span><span id="${uid}_dot_2" class="beat-dot"></span>
              <span id="${uid}_dot_3" class="beat-dot"></span><span id="${uid}_dot_4" class="beat-dot"></span>
            </div>
            <input id="${uid}_bpm" type="number" step="0.5" min="30" max="300" value="${bpm}" class="toogin-input w-16 py-0.5 text-xs font-mono" title="Tempo BPM" />
            <label class="flex items-center gap-1 cursor-pointer"><input id="${uid}_ci" type="checkbox" ${options.countIn !== false ? "checked" : ""} class="accent-[#4ce0e4]" />4B</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="${uid}_fc" type="checkbox" ${options.fullClick ? "checked" : ""} class="accent-[#eb74ab]" />Click</label>
            <span class="opacity-30">|</span>
            <select id="${uid}_lines" class="toogin-input py-0.5 px-1.5 text-[10px] font-mono" title="Visible lyric lines">${lineOpts}</select>
            <div class="flex items-center gap-1" title="Lyric highlight mode">
              <button type="button" id="${uid}_mLine" class="btn-outline py-0.5 px-2 text-[10px]">Line</button>
              <button type="button" id="${uid}_mWord" class="btn-outline py-0.5 px-2 text-[10px]">Word</button>
            </div>
          </div>
        </div>` : ""}
        <div id="${uid}_box" class="tlp-box flex-1 rounded-xl ${transparent ? "bg-transparent border-0" : "bg-[#070709] border border-white/10"} p-3 sm:p-4 text-center flex flex-col gap-1.5 min-h-0 overflow-y-auto">
          <div id="${uid}_stage" class="tlp-stage w-full"></div>
          <div id="${uid}_meta" class="text-[11px] font-mono opacity-55 pt-1"></div>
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
      bind(`${uid}_lines`, "change", (e) => setVisibleLines(e.target.value));
      bind(`${uid}_mLine`, "click", () => setHighlightMode("line"));
      bind(`${uid}_mWord`, "click", () => setHighlightMode("word"));
      updateModeButtons();
    }

    function renderWordByWordLine(item, nextItem, t) {
      const accentHex = item.backup ? "#eb74ab" : "#4ce0e4";
      // 1. Exact enhanced LRC word timings if available
      if (Array.isArray(item.words) && item.words.length) {
        let activeW = -1;
        for (let i = 0; i < item.words.length; i++) {
          if (item.words[i].t <= t) activeW = i; else break;
        }
        return item.words.map((tok, i) => {
          if (i < activeW) return `<span style="color:${accentHex};">${esc(tok.w)}</span>`;
          if (i === activeW) return `<span style="color:${accentHex};text-shadow:0 0 12px ${accentHex};text-decoration:underline;text-underline-offset:4px;">${esc(tok.w)}</span>`;
          return `<span class="opacity-45">${esc(tok.w)}</span>`;
        }).join(" ");
      }
      // 2. Smooth character-weighted interpolation across standard line-timed LRC
      const tokens = item.text.split(/\s+/).filter(Boolean);
      if (!tokens.length) return "";
      const rawDur = nextItem ? (Number(nextItem.t) - Number(item.t)) : 4.2;
      const lineDur = Math.max(0.8, Math.min(6.5, Number.isFinite(rawDur) && rawDur > 0 ? rawDur * 0.92 : 4.0));
      const elapsed = Math.max(0, t - Number(item.t));
      const progress = Math.min(1, elapsed / lineDur);
      const weights = tokens.map(w => Math.max(2, w.length + 1));
      const totalW = weights.reduce((a, b) => a + b, 0);
      let acc = 0;
      let activeIdx = tokens.length - 1;
      for (let i = 0; i < tokens.length; i++) {
        acc += weights[i] / totalW;
        if (progress < acc) { activeIdx = i; break; }
      }
      return tokens.map((tok, i) => {
        if (i < activeIdx) return `<span style="color:${accentHex};">${esc(tok)}</span>`;
        if (i === activeIdx) return `<span style="color:${accentHex};text-shadow:0 0 12px ${accentHex};text-decoration:underline;text-underline-offset:4px;">${esc(tok)}</span>`;
        return `<span class="opacity-45">${esc(tok)}</span>`;
      }).join(" ");
    }

    function renderLines(sec) {
      const stage = document.getElementById(`${uid}_stage`);
      if (!stage) return;

      if (countInBanner != null) {
        stage.innerHTML = `<div class="tlp-countin">COUNT IN: ${countInBanner}</div>`;
        return;
      }

      if (!parsedLrc.length) {
        stage.innerHTML = `<div class="opacity-45 text-xs font-mono py-4">No synced LRC lines loaded</div>`;
        return;
      }

      const t = sec - (Number(lyricsRecord?.offset_ms || 0) / 1000);
      let idx = -1;
      for (let i = 0; i < parsedLrc.length; i++) {
        if (Number(parsedLrc[i].t) <= t) idx = i; else break;
      }

      // Symmetric centered window: keep active line locked in the exact vertical center
      const beforeCount = Math.floor(Math.max(0, visibleLines - 1) / 2);
      const afterCount = Math.max(0, visibleLines - 1 - beforeCount);
      const start = idx < 0 ? -beforeCount : idx - beforeCount;
      const end = idx < 0 ? afterCount : idx + afterCount;

      const rows = [];
      if (idx < 0) {
        for (let b = 0; b < beforeCount; b++) {
          rows.push(`<div class="tlp-line-neighbor opacity-0 select-none" aria-hidden="true">&nbsp;</div>`);
        }
        rows.push(`<div class="tlp-intro">Intro...</div>`);
        for (let a = 0; a < afterCount; a++) {
          if (a < parsedLrc.length) {
            const item = parsedLrc[a];
            const dist = a + 1;
            const opCls = dist === 1 ? "opacity-80" : dist === 2 ? "opacity-60" : "opacity-45";
            const txt = item.text
              ? (item.backup ? `<span class="text-[#eb74ab]">${esc(item.text)}</span>` : esc(item.text))
              : `<span class="opacity-40 italic font-mono text-[11px]">&#9834;</span>`;
            rows.push(`<div class="tlp-line-neighbor ${opCls}">${txt}</div>`);
          } else {
            rows.push(`<div class="tlp-line-neighbor opacity-0 select-none" aria-hidden="true">&nbsp;</div>`);
          }
        }
        stage.classList.toggle("tlp-dense", visibleLines >= 7);
        stage.classList.toggle("tlp-lines-5", visibleLines === 5);
        stage.classList.toggle("tlp-lines-1", visibleLines === 1);
        stage.innerHTML = rows.join("");
        return;
      }

      const dense = visibleLines >= 7;
      stage.classList.toggle("tlp-dense", dense);
      stage.classList.toggle("tlp-lines-1", visibleLines === 1);
      stage.classList.toggle("tlp-lines-5", visibleLines === 5);
      for (let i = start; i <= end; i++) {
        if (i < 0 || i >= parsedLrc.length) {
          rows.push(`<div class="tlp-line-neighbor opacity-0 select-none" aria-hidden="true">&nbsp;</div>`);
          continue;
        }
        const item = parsedLrc[i];
        const nextItem = i + 1 < parsedLrc.length ? parsedLrc[i + 1] : null;
        const isActive = i === idx;
        const isPast = idx >= 0 && i < idx;

        if (isActive) {
          const sizeCls = "tlp-line-active";
          let inner;
          if (!item.text) {
            inner = `<span class="opacity-45 text-xs font-mono">&#9834; Instrumental &#9834;</span>`;
          } else if (highlightMode === "word") {
            inner = renderWordByWordLine(item, nextItem, t);
          } else {
            inner = item.backup
              ? `<span class="text-[#eb74ab]">${esc(item.text)}</span>`
              : `<span class="text-white">${esc(item.text)}</span>`;
          }
          rows.push(`<div class="${sizeCls}">${inner}</div>`);
        } else {
          const dist = idx < 0 ? i + 1 : Math.abs(i - idx);
          const opCls = isPast ? "opacity-35" : (dist === 1 ? "opacity-80" : dist === 2 ? "opacity-60" : "opacity-45");
          const szCls = "tlp-line-neighbor";
          const txt = item.text
            ? (item.backup ? `<span class="text-[#eb74ab]">${esc(item.text)}</span>` : esc(item.text))
            : `<span class="opacity-40 italic font-mono text-[11px]">&#9834;</span>`;
          rows.push(`<div class="${szCls} ${opCls}">${txt}</div>`);
        }
      }

      stage.innerHTML = rows.join("");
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
      countInBanner = null;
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
      countInBanner = null;
      if (lyricsRecord) {
        const rawLrc = lyricsRecord.raw_lrc || lyricsRecord.lyrics_lrc || lyricsRecord.synced_lyrics || "";
        const base = Array.isArray(lyricsRecord.parsed_lines) && lyricsRecord.parsed_lines.length
          ? lyricsRecord.parsed_lines
          : TM.parseLrc(rawLrc);
        parsedLrc = enrichParsedLines(base, rawLrc);
        const hasWordTags = parsedLrc.some(l => Array.isArray(l.words) && l.words.length);
        setBpm(lyricsRecord.bpm_override != null ? Number(lyricsRecord.bpm_override) : (fallbackBpm || 120));
        const meta = document.getElementById(`${uid}_meta`);
        if (meta) {
          meta.textContent = `${parsedLrc.length} LRC lines • ${lyricsRecord.source || "manual"} • offset=${lyricsRecord.offset_ms || 0}ms${hasWordTags ? " • word-timed" : ""}`;
        }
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
      if (box) box.className = `tlp-box flex-1 rounded-xl ${transparent ? "bg-transparent border-0" : "bg-[#070709] border border-white/10"} p-3 sm:p-4 text-center flex flex-col gap-1.5 min-h-0 overflow-y-auto`;
    }

    mountShell();
    return {
      play() { if (!engine.isRunning()) toggle(); },
      pause() { if (engine.isRunning()) toggle(); },
      toggle, reset, nudge, setBpm, setLyrics, setTransparent,
      setVisibleLines, setHighlightMode,
      getVisibleLines: () => visibleLines,
      getHighlightMode: () => highlightMode,
      isRunning: () => engine.isRunning(),
      getElapsedSec: () => engine.getElapsedSec(),
      destroy() { stopLoop(); engine.reset(); }
    };
  }

  global.TooginLyricsPrompter = { create, loadPrefs, VALID_COUNTS };
})(window);
