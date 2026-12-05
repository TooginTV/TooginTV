/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/toogin-music.js
Version: 4.1.4
Role: Shared client-side music theory, sharp-only default transposition,
      5-tuning catalog helper, full enharmonic Major/Minor Jamzone key catalog
      (`JAMZONE_KEY_OPTIONS`), LRC parser, XSS-safe chord-chart renderer,
      Web Audio lookahead 4/4 BPM click/count-in scheduler, dual-channel
      Supabase Realtime subscriber, and universal top-right Gear + Band/Admin
      Hub UI preference controller for all TooginTV karaoke & HUD pages.
Interactions:
  - Loaded by all `/karaoke/*.html` pages (admin, tuesday, obs-trial,
    karaoke, queue, obs-live, obs-stage, voting, tuning, crew, hub).
  - Persists preferences to `localStorage` and `toogin_profiles.ui_preferences`.
  - Emits `window` CustomEvent `toogin:prefs-changed`.
Dependencies: Browser Web Audio API (optional for HUD click); Supabase JS v2
              passed into `hydrateFromProfile()` / `subscribeDualRealtime()`.
Layout: js/toogin-music.js
================================================================================
*/
(function (global) {
  "use strict";

  const STORAGE_KEY = "toogintv_ui_prefs_v4";
  const PREFS_SCHEMA_VER = 2;

  // Canonical 5 TooginTV guitar tunings (sharp-only naming enforced by default)
  const CANONICAL_GUITAR_TUNINGS = [
    { value: "E Standard", semitones: 0, root: "E", short: "E Std (0)" },
    { value: "Drop D Standard", semitones: 0, root: "D", short: "Drop D (0)" },
    { value: "E Half Step", semitones: -1, root: "D#", short: "D# Std (-1)" },
    { value: "Drop D Half Step", semitones: -1, root: "C#", short: "Drop C# (-1)" },
    { value: "Drop B", semitones: -3, root: "B", short: "Drop B (-3)" }
  ];

  // Full Major & Minor enharmonic catalog (sharps AND flats) matching Jamzone's UI verbatim
  const JAMZONE_KEY_OPTIONS = Object.freeze([
    { value: "", label: "— None —", group: "" },
    { value: "C", label: "C", group: "Major" },
    { value: "C#", label: "C#", group: "Major" },
    { value: "Db", label: "Db", group: "Major" },
    { value: "D", label: "D", group: "Major" },
    { value: "D#", label: "D#", group: "Major" },
    { value: "Eb", label: "Eb", group: "Major" },
    { value: "E", label: "E", group: "Major" },
    { value: "F", label: "F", group: "Major" },
    { value: "F#", label: "F#", group: "Major" },
    { value: "Gb", label: "Gb", group: "Major" },
    { value: "G", label: "G", group: "Major" },
    { value: "G#", label: "G#", group: "Major" },
    { value: "Ab", label: "Ab", group: "Major" },
    { value: "A", label: "A", group: "Major" },
    { value: "A#", label: "A#", group: "Major" },
    { value: "Bb", label: "Bb", group: "Major" },
    { value: "B", label: "B", group: "Major" },
    { value: "Cm", label: "Cm", group: "Minor" },
    { value: "C#m", label: "C#m", group: "Minor" },
    { value: "Dbm", label: "Dbm", group: "Minor" },
    { value: "Dm", label: "Dm", group: "Minor" },
    { value: "D#m", label: "D#m", group: "Minor" },
    { value: "Ebm", label: "Ebm", group: "Minor" },
    { value: "Em", label: "Em", group: "Minor" },
    { value: "Fm", label: "Fm", group: "Minor" },
    { value: "F#m", label: "F#m", group: "Minor" },
    { value: "Gbm", label: "Gbm", group: "Minor" },
    { value: "Gm", label: "Gm", group: "Minor" },
    { value: "G#m", label: "G#m", group: "Minor" },
    { value: "Abm", label: "Abm", group: "Minor" },
    { value: "Am", label: "Am", group: "Minor" },
    { value: "A#m", label: "A#m", group: "Minor" },
    { value: "Bbm", label: "Bbm", group: "Minor" },
    { value: "Bm", label: "Bm", group: "Minor" }
  ]);

  const ALL_DROP_TUNINGS = [
    { label: "E Standard", semitones: 0, aliases: ["e standard", "e std", "standard", "e standard (0)"] },
    { label: "Drop D Standard", semitones: 0, aliases: ["drop d", "drop d standard", "drop d (0)"] },
    { label: "E Half Step", semitones: -1, aliases: ["e half step", "eb standard", "eb standard (-1)", "d# standard", "d# std (-1)", "half step down"] },
    { label: "Drop D Half Step", semitones: -1, aliases: ["drop d half step", "drop c#", "drop db", "drop c# (-1)", "drop c# (-3)"] },
    { label: "D Standard", semitones: -2, aliases: ["d standard", "d std", "d standard (-2)", "whole step down"] },
    { label: "Drop C", semitones: -2, aliases: ["drop c", "drop c (-2)", "drop c (-4)"] },
    { label: "C# Standard", semitones: -3, aliases: ["c# standard", "db standard", "c# std"] },
    { label: "Drop B", semitones: -3, aliases: ["drop b", "drop b (-3)", "drop b (-5)"] },
    { label: "C Standard", semitones: -4, aliases: ["c standard", "c std"] },
    { label: "Drop A#", semitones: -4, aliases: ["drop a#", "drop bb"] },
    { label: "B Standard", semitones: -5, aliases: ["b standard", "b std"] },
    { label: "Drop A", semitones: -5, aliases: ["drop a"] }
  ];

  const NOTES_SHARP = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const NOTES_MIXED = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const NOTE_MAP = {
    c: 0, "b#": 0, "c#": 1, db: 1, d: 2, "d#": 3, eb: 3, e: 4, fb: 4,
    f: 5, "e#": 5, "f#": 6, gb: 6, g: 7, "g#": 8, ab: 8, a: 9, "a#": 10,
    bb: 10, b: 11, cb: 11
  };

  let _prefs = loadLocalPrefs();
  let _sbClient = null;
  let _userId = null;
  let _saveTimer = null;
  let _pageId = "default";
  let _columnDefs = [];
  let _isBandOrAdmin = false;

  function defaultPrefs() {
    return { schemaVer: PREFS_SCHEMA_VER, tuningDisplayMode: "sharps_only", columns: {} };
  }

  function loadLocalPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultPrefs();
      const parsed = JSON.parse(raw);
      return {
        ...defaultPrefs(),
        ...parsed,
        columns: { ...(parsed.columns || {}) }
      };
    } catch (_) {
      return defaultPrefs();
    }
  }

  function saveLocalPrefs() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_prefs));
    } catch (_) {}
  }

  function persistRemotePrefs() {
    if (!_sbClient || !_userId) return;
    clearTimeout(_saveTimer);
    _saveTimer = setTimeout(async () => {
      try {
        await _sbClient
          .from("toogin_profiles")
          .update({ ui_preferences: _prefs })
          .eq("id", _userId);
      } catch (_) {}
    }, 450);
  }

  function notifyPrefsChanged() {
    saveLocalPrefs();
    persistRemotePrefs();
    global.dispatchEvent(new CustomEvent("toogin:prefs-changed", { detail: { prefs: _prefs } }));
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeChartUrl(url) {
    const cleaned = String(url || "").trim();
    if (!cleaned) return "";
    if (cleaned.startsWith("/") && !cleaned.startsWith("//")) return cleaned;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.href;
    } catch (_) {}
    return "";
  }

  function buildJamzoneKeyOptionsHtml(selectedValue) {
    const cur = String(selectedValue ?? "").trim();
    const unmapped = JAMZONE_KEY_OPTIONS.filter(o => !o.group);
    const majors = JAMZONE_KEY_OPTIONS.filter(o => o.group === "Major");
    const minors = JAMZONE_KEY_OPTIONS.filter(o => o.group === "Minor");
    const known = new Set(JAMZONE_KEY_OPTIONS.map(o => o.value));
    const optHtml = (o) =>
      `<option value="${escapeHtml(o.value)}"${o.value === cur ? " selected" : ""}>${escapeHtml(o.label)}</option>`;
    let html = unmapped.map(optHtml).join("");
    if (cur && !known.has(cur)) {
      html += `<option value="${escapeHtml(cur)}" selected>${escapeHtml(cur)}</option>`;
    }
    html += `<optgroup label="Major">${majors.map(optHtml).join("")}</optgroup>`;
    html += `<optgroup label="Minor">${minors.map(optHtml).join("")}</optgroup>`;
    return html;
  }

  function parseMusicalRoot(keyStr) {
    const m = String(keyStr || "").trim().match(/^([A-Ga-g][#b]?)(.*)$/);
    if (!m) return null;
    const idx = NOTE_MAP[m[1].toLowerCase()];
    return idx === undefined ? null : { index: idx, suffix: m[2] || "" };
  }

  function getScale(mode) {
    return (mode || _prefs.tuningDisplayMode) === "sharps_flats" ? NOTES_MIXED : NOTES_SHARP;
  }

  function formatJamzoneKey(keyStr) {
    return String(keyStr ?? "").trim();
  }

  function formatKey(keyStr, mode) {
    const p = parseMusicalRoot(keyStr);
    return p ? getScale(mode)[p.index] + p.suffix : String(keyStr || "—");
  }

  function transposeChordToken(chord, semitones, mode) {
    const scale = getScale(mode);
    return String(chord || "").replace(/^([A-Ga-g][#b]?)(.*)$/, (_, root, rest) => {
      const idx = NOTE_MAP[root.toLowerCase()];
      if (idx === undefined) return chord;
      return scale[((idx + semitones) % 12 + 12) % 12] + rest;
    });
  }

  function transposeBracketedLine(line, semitones, mode) {
    return String(line || "").replace(/\[([^\]]+)\]/g, (_, token) => {
      const transposed = token
        .split("/")
        .map(part => transposeChordToken(part.trim(), semitones, mode))
        .join("/");
      return "[" + transposed + "]";
    });
  }

  function resolveTuningInfo(tuningStr) {
    const norm = String(tuningStr || "").trim().toLowerCase();
    if (!norm) return ALL_DROP_TUNINGS[0];
    for (const t of ALL_DROP_TUNINGS) {
      if (t.label.toLowerCase() === norm || t.aliases.includes(norm)) return t;
    }
    const semiMatch = norm.match(/\(([+-]?\d+)\)/);
    return {
      label: String(tuningStr).trim(),
      semitones: semiMatch ? (parseInt(semiMatch[1], 10) || 0) : 0
    };
  }

  function getOriginalToTuningDelta(originalKey, tuningOffset) {
    const tuning = resolveTuningInfo(tuningOffset);
    const parsedOrig = parseMusicalRoot(originalKey);
    const guitarKey = parsedOrig
      ? transposeChordToken(originalKey, tuning.semitones, _prefs.tuningDisplayMode)
      : "—";
    const delta = tuning.semitones;
    return {
      semitones: delta,
      label: `${delta > 0 ? "+" : ""}${delta} semi`,
      originalFormatted: formatKey(originalKey),
      guitarKeyFormatted: guitarKey,
      tuningLabel: tuning.label
    };
  }

  function formatTuningBadge(originalKey, tuningOffset) {
    const info = getOriginalToTuningDelta(originalKey, tuningOffset);
    const hasOrig = Boolean(String(originalKey || "").trim()) && info.guitarKeyFormatted !== "\u2014";
    if (!hasOrig || _prefs.tuningDisplayMode === "dropdown_style") {
      return `${info.tuningLabel} (${info.label})`;
    }
    return _prefs.tuningDisplayMode === "dropdown_style"
      ? `${info.tuningLabel} (${info.label})`
      : `${info.guitarKeyFormatted} • ${info.tuningLabel} (${info.label})`;
  }

  function parseLrc(raw) {
    const lines = [];
    const tsRe = /\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\]/g;
    for (const row of String(raw || "").split(/\r?\n/)) {
      const matches = Array.from(row.matchAll(tsRe));
      if (!matches.length) continue;
      let text = row.replace(tsRe, "").trim();
      const backup = text.startsWith("[B]");
      if (backup) text = text.replace(/^\[B\]\s*/, "");
      for (const m of matches) {
        const sec = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
        lines.push({ t: Number(sec.toFixed(3)), text, backup });
      }
    }
    return lines.sort((a, b) => a.t - b.t);
  }

  function renderChartHtml(chartText, semitones = 0, mode) {
    const raw = typeof chartText === "string" ? chartText : "";
    if (!raw.trim()) return `<div class="opacity-60 italic">No text chord chart stored.</div>`;
    return raw.split(/\r?\n/).map(line => {
      const trimmed = line.trim();
      if (!trimmed) return `<div style="height:0.55rem;"></div>`;
      if (trimmed.startsWith("#")) {
        return `<div style="color:var(--primary-pink,#eb74ab);font-family:'Montserrat',sans-serif;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;margin-top:0.55rem;font-size:0.85em;">${escapeHtml(trimmed.replace(/^#+\s*/, ""))}</div>`;
      }
      const transposed = transposeBracketedLine(line, semitones, mode);
      const escaped = escapeHtml(transposed).replace(
        /\[([^\]]+)\]/g,
        `<span style="display:inline-block;padding:0.05rem 0.35rem;margin:0 0.1rem;border-radius:6px;background:rgba(76,224,228,0.18);color:var(--primary-cyan,#4ce0e4);font-weight:800;">$1</span>`
      );
      return `<div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;line-height:1.65;white-space:pre-wrap;">${escaped}</div>`;
    }).join("");
  }

  // ------------------------------------------------------------------------
  // Web Audio Lookahead Scheduler (Jitter-Free 4/4 Count-In & Click Track)
  // ------------------------------------------------------------------------
  function createClickEngine(options = {}) {
    const LOOKAHEAD_MS = 25;
    const SCHEDULE_AHEAD_SEC = 0.11;

    let ctx = null;
    let timerId = null;
    let running = false;
    let mode = "idle"; // idle | countin | song
    let bpm = Number(options.bpm) || 120;
    let countInEnabled = options.countIn !== false;
    let fullClickEnabled = Boolean(options.fullClick);
    let nextNoteTime = 0;
    let beatIndex = 0;
    let songStartAudioTime = 0;
    let pausedElapsedSec = 0;

    function ensureCtx() {
      if (!ctx) ctx = new (global.AudioContext || global.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      return ctx;
    }

    function clampBpm(val) {
      const num = parseFloat(val);
      if (!Number.isFinite(num)) return 120;
      return Math.max(30, Math.min(300, Number(num.toFixed(2))));
    }

    function scheduleTone(audioTime, isBeatOne, isCountIn) {
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isBeatOne ? "triangle" : "sine";
      const freq = isCountIn ? (isBeatOne ? 1320 : 880) : (isBeatOne ? 1150 : 760);
      osc.frequency.setValueAtTime(freq, audioTime);
      gain.gain.setValueAtTime(isBeatOne ? 0.36 : 0.2, audioTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioTime + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(audioTime);
      osc.stop(audioTime + 0.06);
    }

    function schedulerTick() {
      if (!running || !ctx) return;
      const secPerBeat = 60 / bpm;

      while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
        const scheduledAt = nextNoteTime;
        const delayMs = Math.max(0, (scheduledAt - ctx.currentTime) * 1000);

        if (mode === "countin") {
          const currentBeat = beatIndex + 1;
          if (beatIndex < 4) {
            scheduleTone(scheduledAt, beatIndex === 0, true);
            setTimeout(() => {
              if (running && mode === "countin" && typeof options.onCountInBeat === "function") {
                options.onCountInBeat(currentBeat);
              }
            }, delayMs);
            beatIndex += 1;
            nextNoteTime += secPerBeat;
          } else {
            mode = "song";
            songStartAudioTime = scheduledAt;
            pausedElapsedSec = 0;
            beatIndex = 0;
            setTimeout(() => {
              if (running && typeof options.onSongStart === "function") {
                options.onSongStart();
              }
            }, delayMs);
          }
        } else if (mode === "song") {
          const beatInBar = (beatIndex % 4) + 1;
          if (fullClickEnabled) {
            scheduleTone(scheduledAt, beatInBar === 1, false);
          }
          setTimeout(() => {
            if (running && mode === "song" && typeof options.onSongBeat === "function") {
              options.onSongBeat(beatInBar, beatIndex);
            }
          }, delayMs);
          beatIndex += 1;
          nextNoteTime += secPerBeat;
        }
      }
    }

    function getElapsedSec() {
      if (!running) return pausedElapsedSec;
      if (mode === "countin" || !ctx) return pausedElapsedSec;
      return Math.max(0, ctx.currentTime - songStartAudioTime);
    }

    function start() {
      if (running) return;
      const ac = ensureCtx();
      running = true;
      const secPerBeat = 60 / bpm;
      if (pausedElapsedSec < 0.05 && countInEnabled) {
        mode = "countin";
        beatIndex = 0;
        nextNoteTime = ac.currentTime + 0.04;
      } else {
        mode = "song";
        songStartAudioTime = ac.currentTime - pausedElapsedSec;
        const nextBeatIdx = Math.ceil(pausedElapsedSec / secPerBeat);
        beatIndex = nextBeatIdx;
        nextNoteTime = songStartAudioTime + nextBeatIdx * secPerBeat;
      }
      clearInterval(timerId);
      timerId = setInterval(schedulerTick, LOOKAHEAD_MS);
      schedulerTick();
    }

    function pause() {
      if (!running) return;
      pausedElapsedSec = getElapsedSec();
      running = false;
      mode = "idle";
      clearInterval(timerId);
      timerId = null;
    }

    function reset() {
      running = false;
      mode = "idle";
      pausedElapsedSec = 0;
      beatIndex = 0;
      clearInterval(timerId);
      timerId = null;
    }

    function nudge(deltaSec) {
      const nextVal = Math.max(0, getElapsedSec() + deltaSec);
      pausedElapsedSec = nextVal;
      if (running && mode === "song" && ctx) {
        const secPerBeat = 60 / bpm;
        songStartAudioTime = ctx.currentTime - nextVal;
        const nextBeatIdx = Math.ceil(nextVal / secPerBeat);
        beatIndex = nextBeatIdx;
        nextNoteTime = songStartAudioTime + nextBeatIdx * secPerBeat;
      }
      return nextVal;
    }

    return {
      start,
      pause,
      reset,
      nudge,
      toggle() { if (running) pause(); else start(); return running; },
      isRunning: () => running,
      getMode: () => mode,
      getElapsedSec,
      setBpm(v) {
        const cur = getElapsedSec();
        bpm = clampBpm(v);
        if (running && mode === "song" && ctx) {
          const secPerBeat = 60 / bpm;
          songStartAudioTime = ctx.currentTime - cur;
          beatIndex = Math.ceil(cur / secPerBeat);
          nextNoteTime = songStartAudioTime + beatIndex * secPerBeat;
        }
        return bpm;
      },
      getBpm: () => bpm,
      setCountIn(on) { countInEnabled = Boolean(on); },
      setFullClick(on) { fullClickEnabled = Boolean(on); }
    };
  }

  // ------------------------------------------------------------------------
  // Dual-Channel Resilient Supabase Realtime Subscriber
  // ------------------------------------------------------------------------
  function subscribeDualRealtime(sbClient, baseName, tables, onChange, pollMs = 15000) {
    if (!sbClient || !Array.isArray(tables) || !tables.length) return () => {};
    let debounce = null;
    let pollTimer = null;
    const trigger = (payload) => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        try { onChange(payload); } catch (_) {}
      }, 120);
    };

    const channels = tables.map((tbl, idx) => {
      const ch = sbClient.channel(`${baseName}_${tbl}_${idx}`);
      ch.on("postgres_changes", { event: "*", schema: "public", table: tbl }, trigger);
      ch.subscribe();
      return ch;
    });

    if (pollMs > 0) {
      pollTimer = setInterval(() => {
        if (document.visibilityState === "visible") trigger({ source: "poll" });
      }, pollMs);
    }

    return () => {
      clearTimeout(debounce);
      clearInterval(pollTimer);
      for (const ch of channels) {
        try { sbClient.removeChannel(ch); } catch (_) {}
      }
    };
  }

  // ------------------------------------------------------------------------
  // Table Column State & Universal Top-Right Gear + Band/Admin Hub Controls
  // ------------------------------------------------------------------------
  function getPageColumnState(pageId, defs) {
    const pid = pageId || _pageId;
    const list = defs || _columnDefs;
    const defaultOrder = list.map(d => d.id);
    const saved = _prefs.columns[pid] || {};
    const validOrder = Array.isArray(saved.order)
      ? saved.order.filter(id => defaultOrder.includes(id))
      : [];
    for (const id of defaultOrder) {
      if (!validOrder.includes(id)) validOrder.push(id);
    }
    const hidden = Array.isArray(saved.hidden)
      ? saved.hidden.filter(id => defaultOrder.includes(id))
      : [];
    const isV2 = Number(saved.v || 0) >= PREFS_SCHEMA_VER;
    const savedOrderSet = new Set(Array.isArray(saved.order) ? saved.order : []);
    const hiddenSet = new Set(hidden);
    for (const def of list) {
      if (def.defaultHidden && (!isV2 || !savedOrderSet.has(def.id))) {
        hiddenSet.add(def.id);
      }
    }
    return { order: validOrder, hidden: Array.from(hiddenSet) };
  }

  function setTuningDisplayMode(mode) {
    const allowed = ["sharps_only", "sharps_flats", "dropdown_style"];
    if (allowed.includes(mode)) {
      _prefs.tuningDisplayMode = mode;
      notifyPrefsChanged();
    }
    return _prefs.tuningDisplayMode;
  }

  function isColumnVisible(pageId, defs, colId, isBandOrAdmin) {
    const list = defs || _columnDefs;
    const def = list.find(d => d.id === colId);
    if (!def) return false;
    if (def.bandOnly && !(isBandOrAdmin !== undefined ? isBandOrAdmin : _isBandOrAdmin)) return false;
    const st = getPageColumnState(pageId, list);
    return !st.hidden.includes(colId);
  }

  function setPageColumnState(pageId, state) {
    _prefs.columns[pageId || _pageId] = {
      order: [...state.order],
      hidden: [...state.hidden],
      v: PREFS_SCHEMA_VER
    };
    notifyPrefsChanged();
  }

  function injectTopRightControls(options = {}) {
    _pageId = options.pageId || "default";
    _columnDefs = Array.isArray(options.columns) ? options.columns : [];
    let dock = document.getElementById("tooginTopRightDock");
    if (!dock) {
      dock = document.createElement("div");
      dock.id = "tooginTopRightDock";
      dock.style.cssText = "position:fixed;top:0.85rem;right:0.9rem;z-index:45;display:flex;align-items:center;gap:0.45rem;";
      document.body.appendChild(dock);
    }
    dock.innerHTML = `
      <a id="tooginBandHubBtn" href="hub.html" class="hidden" style="background:var(--primary-cyan,#4ce0e4);color:#111;font-family:'Montserrat',sans-serif;font-weight:800;font-size:0.72rem;padding:0.45rem 0.85rem;border-radius:999px;text-decoration:none;box-shadow:0 4px 12px rgba(0,0,0,0.28);letter-spacing:0.4px;text-transform:uppercase;">🎸 Band Hub</a>
      <a id="tooginAdminHubBtn" href="admin.html" class="hidden" style="background:var(--primary-pink,#eb74ab);color:#fff;font-family:'Montserrat',sans-serif;font-weight:800;font-size:0.72rem;padding:0.45rem 0.85rem;border-radius:999px;text-decoration:none;box-shadow:0 4px 12px rgba(0,0,0,0.28);letter-spacing:0.4px;text-transform:uppercase;">🛠️ Admin</a>
      <button id="tooginGearBtn" type="button" title="Display, Tuning & Column Settings" style="background:var(--card-bg,#1a1a1a);color:var(--text-color,#f5f5f5);border:2px solid var(--primary-pink,#eb74ab);width:38px;height:38px;border-radius:999px;font-size:1.05rem;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,0.28);display:inline-flex;align-items:center;justify-content:center;">⚙️</button>
    `;

    if (!document.getElementById("tooginGearModal")) {
      const modal = document.createElement("div");
      modal.id = "tooginGearModal";
      modal.className = "hidden";
      modal.style.cssText = "position:fixed;inset:0;z-index:60;background:rgba(0,0,0,0.82);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:1rem;";
      modal.innerHTML = `
        <div class="toogin-panel" style="max-width:480px;width:100%;padding:1.25rem;max-height:88vh;overflow-y:auto;">
          <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border-color);padding-bottom:0.65rem;margin-bottom:0.85rem;">
            <strong style="color:var(--primary-pink);font-family:'Montserrat',sans-serif;font-size:0.95rem;">⚙️ Display, Tuning &amp; Column Preferences</strong>
            <button type="button" id="tooginGearClose" style="background:none;border:none;color:inherit;font-weight:800;font-size:1rem;cursor:pointer;">✕</button>
          </div>
          <div style="margin-bottom:1rem;">
            <label style="display:block;font-size:0.72rem;font-weight:800;text-transform:uppercase;opacity:0.8;margin-bottom:0.35rem;">Tuning &amp; Key Display Style</label>
            <select id="tooginTuningModeSelect" class="toogin-input" style="width:100%;font-size:0.82rem;font-weight:600;">
              <option value="sharps_only">Sharps Only (#) — e.g. C#, D#, F#, G#, A#</option>
              <option value="sharps_flats">Sharps &amp; Flats — e.g. Bb, Eb, Ab, F#, C#</option>
              <option value="dropdown_style">Dropdown Tuning Style — e.g. Drop D Standard, E Half Step</option>
            </select>
          </div>
          <div style="margin-bottom:1rem;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;padding:0.5rem 0.65rem;border-radius:10px;border:1px solid var(--border-color);background:var(--subcard-bg);"><span style="font-size:0.75rem;font-weight:800;text-transform:uppercase;opacity:0.85;">Appearance Theme</span><button type="button" id="tooginGearThemeBtn" class="btn-outline" style="padding:0.3rem 0.75rem;font-size:0.72rem;">Switch to Dark Mode</button></div>
          <div id="tooginGearColsWrap" style="margin-bottom:1rem;"></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;padding-top:0.5rem;border-top:1px solid var(--border-color);">
            <button type="button" id="tooginGearReset" style="background:none;border:none;color:var(--primary-pink);text-decoration:underline;font-size:0.75rem;font-weight:700;cursor:pointer;">Reset Defaults</button>
            <button type="button" id="tooginGearDone" class="btn-pink" style="padding:0.45rem 1.1rem;font-size:0.75rem;">Done</button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.addEventListener("click", (e) => { if (e.target === modal) closeGearModal(); });
      document.getElementById("tooginGearClose").onclick = closeGearModal;
      document.getElementById("tooginGearDone").onclick = closeGearModal;
      document.getElementById("tooginTuningModeSelect").onchange = (e) => {
        _prefs.tuningDisplayMode = e.target.value;
        notifyPrefsChanged();
      };
      document.getElementById("tooginGearReset").onclick = () => {
        _prefs.tuningDisplayMode = "sharps_only";
        delete _prefs.columns[_pageId];
        renderGearModalBody();
        notifyPrefsChanged();
      };
    }
    document.getElementById("tooginGearBtn").onclick = openGearModal;
  }

  function updateAdminHubVisibility(profile) {
    const adminBtn = document.getElementById("tooginAdminHubBtn");
    const bandBtn = document.getElementById("tooginBandHubBtn");
    const isAdmin = Boolean(profile && profile.is_admin === true);
    const isBand = Boolean(profile && (profile.is_admin === true || profile.is_band_member === true));
    _isBandOrAdmin = isBand;
    if (adminBtn) adminBtn.classList.toggle("hidden", !isAdmin);
    if (bandBtn) bandBtn.classList.toggle("hidden", !isBand);
  }

  function hydrateFromProfile(sbClient, user, profile) {
    _sbClient = sbClient || null;
    _userId = user ? user.id : null;
    updateAdminHubVisibility(profile);
    if (profile && profile.ui_preferences && typeof profile.ui_preferences === "object") {
      _prefs = {
        ...defaultPrefs(),
        ..._prefs,
        ...profile.ui_preferences,
        columns: {
          ...(_prefs.columns || {}),
          ...(profile.ui_preferences.columns || {})
        }
      };
      saveLocalPrefs();
      global.dispatchEvent(new CustomEvent("toogin:prefs-changed", { detail: { prefs: _prefs } }));
    }
  }

  function openGearModal() {
    renderGearModalBody();
    document.getElementById("tooginGearModal")?.classList.remove("hidden");
  }

  function closeGearModal() {
    document.getElementById("tooginGearModal")?.classList.add("hidden");
  }

  function renderGearModalBody() {
    const themeBtn = document.getElementById("tooginGearThemeBtn");
    if (themeBtn) {
      const syncThemeBtn = () => {
        const isDark = document.body.classList.contains("dark-mode");
        themeBtn.textContent = isDark ? "Switch to Light Mode" : "Switch to Dark Mode";
      };
      syncThemeBtn();
      themeBtn.onclick = () => {
        if (typeof global.toggleTooginTheme === "function") global.toggleTooginTheme();
        syncThemeBtn();
      };
    }
    const sel = document.getElementById("tooginTuningModeSelect");
    if (sel) sel.value = _prefs.tuningDisplayMode || "sharps_only";
    const wrap = document.getElementById("tooginGearColsWrap");
    if (!wrap) return;
    if (!_columnDefs.length) {
      wrap.innerHTML = `<div style="font-size:0.75rem;opacity:0.7;">No configurable table columns on this view.</div>`;
      return;
    }
    const state = getPageColumnState(_pageId, _columnDefs);
    const defMap = new Map(_columnDefs.map(d => [d.id, d]));
    wrap.innerHTML = `
      <div style="font-size:0.72rem;font-weight:800;text-transform:uppercase;opacity:0.8;margin-bottom:0.45rem;">Columns (Show / Hide &amp; Reorder)</div>
      <div style="display:flex;flex-direction:column;gap:0.35rem;">
        ${state.order.map((colId, idx) => {
          const def = defMap.get(colId);
          if (def && def.bandOnly && !_isBandOrAdmin) return "";
          if (!def) return "";
          const isHidden = state.hidden.includes(colId);
          return `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:0.4rem 0.6rem;border-radius:10px;border:1px solid var(--border-color);background:var(--subcard-bg);font-size:0.78rem;">
              <label style="display:flex;align-items:center;gap:0.5rem;cursor:pointer;font-weight:600;">
                <input type="checkbox" data-col-toggle="${escapeHtml(colId)}" ${!isHidden ? "checked" : ""} ${def.locked ? "disabled" : ""} style="accent-color:var(--primary-pink);width:16px;height:16px;" />
                <span>${escapeHtml((_isBandOrAdmin && def.bandLabel) ? def.bandLabel : def.label)}</span>
              </label>
              <div style="display:flex;gap:0.25rem;">
                <button type="button" data-col-move="${escapeHtml(colId)}" data-delta="-1" ${idx === 0 ? "disabled" : ""} style="padding:0.15rem 0.45rem;border-radius:6px;border:1px solid var(--border-color);cursor:pointer;">▲</button>
                <button type="button" data-col-move="${escapeHtml(colId)}" data-delta="1" ${idx === state.order.length - 1 ? "disabled" : ""} style="padding:0.15rem 0.45rem;border-radius:6px;border:1px solid var(--border-color);cursor:pointer;">▼</button>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    `;
    wrap.querySelectorAll("[data-col-toggle]").forEach(cb => {
      cb.onchange = () => {
        const cid = cb.getAttribute("data-col-toggle");
        const nextHidden = new Set(state.hidden);
        if (cb.checked) nextHidden.delete(cid); else nextHidden.add(cid);
        setPageColumnState(_pageId, { order: state.order, hidden: Array.from(nextHidden) });
        renderGearModalBody();
      };
    });
    wrap.querySelectorAll("[data-col-move]").forEach(btn => {
      btn.onclick = () => {
        const cid = btn.getAttribute("data-col-move");
        const delta = parseInt(btn.getAttribute("data-delta"), 10);
        const i = state.order.indexOf(cid);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= state.order.length) return;
        const nextOrder = [...state.order];
        const [moved] = nextOrder.splice(i, 1);
        nextOrder.splice(j, 0, moved);
        setPageColumnState(_pageId, { order: nextOrder, hidden: state.hidden });
        renderGearModalBody();
      };
    });
  }

  global.TooginMusic = {
    VERSION: "4.1.7",
    CANONICAL_GUITAR_TUNINGS,
    JAMZONE_KEY_OPTIONS,
    ALL_DROP_TUNINGS,
    escapeHtml,
    sanitizeChartUrl,
    buildJamzoneKeyOptionsHtml,
    parseMusicalRoot,
    formatKey,
    formatJamzoneKey,
    isColumnVisible,
    transposeChordToken,
    transposeBracketedLine,
    resolveTuningInfo,
    getOriginalToTuningDelta,
    formatTuningBadge,
    parseLrc,
    renderChartHtml,
    createClickEngine,
    subscribeDualRealtime,
    getPrefs: () => _prefs,
    setTuningDisplayMode,
    getPageColumnState,
    setPageColumnState,
    injectTopRightControls,
    hydrateFromProfile,
    updateAdminHubVisibility,
    openGearModal,
    closeGearModal
  };
})(window);
