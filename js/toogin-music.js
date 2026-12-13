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
    { value: "E Standard", semitones: 0, root: "E", short: "E Std" },
    { value: "Drop D Standard", semitones: 0, root: "D", short: "Drop D" },
    { value: "E Half Step", semitones: -1, root: "D#", short: "D# Std" },
    { value: "Drop D Half Step", semitones: -1, root: "C#", short: "Drop C#" },
    { value: "Drop B", semitones: -3, root: "B", short: "Drop B" }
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
    { label: "E Standard", semitones: 0, aliases: ["e standard", "e std", "standard", "e standard (0)", "standard guitar", "standard gtr.", "standard gtr"] },
    { label: "Drop D Standard", semitones: 0, aliases: ["drop d", "drop d standard", "drop d (0)", "drop d standard (0)"] },
    { label: "E Half Step", semitones: -1, aliases: ["e half step", "e half step (-1)", "eb standard", "eb standard (-1)", "eb std", "eb std (-1)", "d# standard", "d# standard (-1)", "d# std", "d# std (-1)", "half step down", "half-step gtr.", "half-step gtr", "half step gtr"] },
    { label: "Drop D Half Step", semitones: -1, aliases: ["drop d half step", "drop d half step (-1)", "drop d (-1)", "drop c#", "drop db", "drop db (-1)", "drop c# (-1)", "drop c# (-3)"] },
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
    return { schemaVer: PREFS_SCHEMA_VER, tuningDisplayMode: "sharps_only", instrumentType: "Rhythm Guitar", chartViewMode: "picture", stageLayouts: {}, columns: {}, sorts: {} };
  }

  function loadLocalPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultPrefs();
      const parsed = JSON.parse(raw);
      return {
        ...defaultPrefs(),
        ...parsed,
        columns: { ...(parsed.columns || {}) },
        sorts: { ...(parsed.sorts || {}) }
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

  function buildTuningOptionsHtml(selectedValue) {
    const raw = String(selectedValue ?? "").trim();
    const resolved = raw ? resolveTuningInfo(raw).label : "";
    const canonicalVals = CANONICAL_GUITAR_TUNINGS.map(t => t.value);
    const extraVals = ALL_DROP_TUNINGS.map(t => t.label).filter(l => !canonicalVals.includes(l));
    const known = new Set([...canonicalVals, ...extraVals]);
    const cur = raw ? (known.has(resolved) ? resolved : raw) : "";
    const opt = (v, lbl) => `<option value="${escapeHtml(v)}"${v === cur ? " selected" : ""}>${escapeHtml(lbl || v)}</option>`;
    let html = "";
    if (!cur) html += opt("", "\u2014 Unset \u2014");
    else if (!known.has(cur)) html += opt(cur, cur);
    html += `<optgroup label="Canonical 5">${canonicalVals.map(v => opt(v, v)).join("")}</optgroup>`;
    html += `<optgroup label="Other Tunings">${extraVals.map(v => opt(v, v)).join("")}</optgroup>`;
    return html;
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
    info.tuningLabel = info.tuningLabel.replace(/\s*\([+-]?\d+\)\s*$/, "").trim();
    const hasOrig = Boolean(String(originalKey || "").trim()) && info.guitarKeyFormatted !== "\u2014";
    if (!hasOrig || _prefs.tuningDisplayMode === "dropdown_style") {
      return info.tuningLabel;
    }
    return _prefs.tuningDisplayMode === "dropdown_style"
      ? info.tuningLabel
      : `${info.guitarKeyFormatted} • ${info.tuningLabel}`;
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

  function formatBracketedTextLine(line, semitones, mode) {
    const transposed = transposeBracketedLine(line, semitones, mode);
    const escaped = escapeHtml(transposed).replace(
      /\[([^\]]+)\]/g,
      `<span class="toogin-chart-chord">$1</span>`
    );
    return `<div class="toogin-chart-line">${escaped}</div>`;
  }

  function tryParseStructuredChart(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed || (trimmed[0] !== "{" && trimmed[0] !== "[")) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object") return parsed;
    } catch (_) {}
    return null;
  }

  function renderStructuredChartHtml(data, semitones, mode) {
    const parts = [];
    const sections = Array.isArray(data)
      ? data
      : Array.isArray(data.sections)
        ? data.sections
        : Array.isArray(data.parts)
          ? data.parts
          : Array.isArray(data.chords)
            ? data.chords
            : null;

    if (!Array.isArray(data)) {
      const metaBadges = [];
      if (data.instrument) metaBadges.push(`<span>Instrument: <strong>${escapeHtml(String(data.instrument).toUpperCase())}</strong></span>`);
      if (data.key) metaBadges.push(`<span>Key: <strong>${escapeHtml(formatKey(data.key, mode))}</strong></span>`);
      if (data.tuning) metaBadges.push(`<span>Tuning: <strong>${escapeHtml(data.tuning)}</strong></span>`);
      if (data.bpm) metaBadges.push(`<span>BPM: <strong>${escapeHtml(data.bpm)}</strong></span>`);
      if (metaBadges.length) {
        parts.push(`<div class="toogin-chart-meta-bar">${metaBadges.join(" &bull; ")}</div>`);
      }
    }

    if (sections && sections.length) {
      for (const sec of sections) {
        if (typeof sec === "string") {
          parts.push(`<div class="toogin-chart-section">${formatBracketedTextLine(sec, semitones, mode)}</div>`);
          continue;
        }
        if (!sec || typeof sec !== "object") continue;
        const title = sec.name || sec.section || sec.title || sec.label || "";
        const rawLines = sec.lines ?? sec.chords ?? sec.content ?? sec.bars ?? "";
        const lineArr = Array.isArray(rawLines)
          ? rawLines.flatMap(item => String(item ?? "").split(/\r?\n/))
          : String(rawLines ?? "").split(/\r?\n/);
        const linesHtml = lineArr
          .map(ln => ln.trim() ? formatBracketedTextLine(ln, semitones, mode) : `<div style="height:0.35rem;"></div>`)
          .join("");
        parts.push(
          `<div class="toogin-chart-section">` +
            (title ? `<div class="toogin-chart-sec-title">${escapeHtml(title)}</div>` : "") +
            linesHtml +
          `</div>`
        );
      }
    } else if (!Array.isArray(data) && typeof data.text === "string") {
      parts.push(`<div class="toogin-chart-section">${data.text.split(/\r?\n/).map(ln => formatBracketedTextLine(ln, semitones, mode)).join("")}</div>`);
    }

    const notesRaw = !Array.isArray(data) ? (data.notes ?? data.note ?? data.cues ?? "") : "";
    const notesList = Array.isArray(notesRaw)
      ? notesRaw.map(n => String(n || "").trim()).filter(Boolean)
      : String(notesRaw || "").split(/\r?\n/).map(n => n.trim()).filter(Boolean);
    if (notesList.length) {
      parts.push(
        `<div class="toogin-chart-notes">` +
          `<div class="toogin-chart-notes-title">Stage Notes</div>` +
          notesList.map(n => `<div>${escapeHtml(n)}</div>`).join("") +
        `</div>`
      );
    }

    return parts.length ? `<div class="toogin-chart-doc">${parts.join("")}</div>` : "";
  }

  function renderChartHtml(chartText, semitones = 0, mode) {
    const raw = typeof chartText === "string" ? chartText : (chartText && typeof chartText === "object" ? JSON.stringify(chartText) : "");
    if (!raw.trim()) return `<div class="opacity-60 italic">No text chord chart stored.</div>`;
    const structured = tryParseStructuredChart(raw);
    if (structured) {
      const rendered = renderStructuredChartHtml(structured, semitones, mode);
      if (rendered) return rendered;
    }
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
    let runId = 0;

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
        const myRun = runId;

        if (mode === "countin") {
          const currentBeat = beatIndex + 1;
          if (beatIndex < 4) {
            scheduleTone(scheduledAt, beatIndex === 0, true);
            setTimeout(() => {
              if (running && runId === myRun && mode === "countin" && typeof options.onCountInBeat === "function") {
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
              if (running && runId === myRun && typeof options.onSongStart === "function") {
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
            if (running && runId === myRun && mode === "song" && typeof options.onSongBeat === "function") {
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
      runId += 1;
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
      runId += 1;
      if (!running) return;
      pausedElapsedSec = getElapsedSec();
      running = false;
      mode = "idle";
      clearInterval(timerId);
      timerId = null;
    }

    function reset() {
      runId += 1;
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
  let _rtChannelSeq = 0;

  function subscribeDualRealtime(sbClient, baseName, tables, onChange, pollMs = 15000) {
    if (!sbClient || !Array.isArray(tables) || !tables.length) return () => {};
    let debounce = null;
    let pollTimer = null;
    const gen = ++_rtChannelSeq;
    const trigger = (payload) => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        try { onChange(payload); } catch (_) {}
      }, 120);
    };

    const channels = tables.map((tbl, idx) => {
      const ch = sbClient.channel(`${baseName}_${tbl}_${idx}_${gen}`);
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
    for (let _di = 0; _di < defaultOrder.length; _di++) {
      const id = defaultOrder[_di];
      if (validOrder.includes(id)) continue;
      const prevId = _di > 0 ? defaultOrder[_di - 1] : null;
      const prevIdx = prevId ? validOrder.indexOf(prevId) : -1;
      if (prevIdx >= 0) validOrder.splice(prevIdx + 1, 0, id);
      else validOrder.push(id);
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

  const INSTRUMENT_TYPES = Object.freeze([
    "Lead Guitar",
    "Rhythm Guitar",
    "Bass",
    "Drums",
    "Keyboard",
    "Other"
  ]);

  let _stageLayoutSaveTimers = {};
  let _stageLayoutDirty = {};
  let _stageHydrateSeq = 0;

  function getInstrumentType() {
    return INSTRUMENT_TYPES.includes(_prefs.instrumentType) ? _prefs.instrumentType : "Rhythm Guitar";
  }

  function setInstrumentType(instType) {
    if (INSTRUMENT_TYPES.includes(instType)) {
      _prefs.instrumentType = instType;
      notifyPrefsChanged();
    }
    return getInstrumentType();
  }

  function getChartViewMode() {
    return _prefs.chartViewMode === "text" ? "text" : "picture";
  }

  function setChartViewMode(mode) {
    _prefs.chartViewMode = mode === "text" ? "text" : "picture";
    notifyPrefsChanged();
    return _prefs.chartViewMode;
  }

  function getStageLayoutForInstrument(instType) {
    const key = INSTRUMENT_TYPES.includes(instType) ? instType : getInstrumentType();
    const map = (_prefs.stageLayouts && typeof _prefs.stageLayouts === "object") ? _prefs.stageLayouts : {};
    return map[key] ? { ...map[key] } : null;
  }

  function persistStageLayoutToDb(instType, layoutObj) {
    if (!_sbClient || !_userId) return;
    const key = INSTRUMENT_TYPES.includes(instType) ? instType : getInstrumentType();
    _stageLayoutDirty[key] = (_stageLayoutDirty[key] || 0) + 1;
    const saveTok = _stageLayoutDirty[key];
    clearTimeout(_stageLayoutSaveTimers[key]);
    _stageLayoutSaveTimers[key] = setTimeout(async () => {
      try {
        await _sbClient
          .from("toogin_stage_layouts")
          .upsert(
            {
              uid: _userId,
              instrument_type: key,
              layout_json: layoutObj
            },
            { onConflict: "uid,instrument_type" }
          );
      } catch (_) {}
    finally { if (_stageLayoutDirty[key] === saveTok) delete _stageLayoutDirty[key]; }
    }, 350);
  }

  function setStageLayoutForInstrument(instType, layoutObj) {
    const key = INSTRUMENT_TYPES.includes(instType) ? instType : getInstrumentType();
    if (!_prefs.stageLayouts || typeof _prefs.stageLayouts !== "object") _prefs.stageLayouts = {};
    _prefs.stageLayouts[key] = { ...layoutObj };
    notifyPrefsChanged();
    persistStageLayoutToDb(key, _prefs.stageLayouts[key]);
    return _prefs.stageLayouts[key];
  }

  async function hydrateStageLayoutsFromDb(sbClient, userId) {
    const client = sbClient || _sbClient;
    const uid = userId || _userId;
    if (!client || !uid) return _prefs.stageLayouts || {};
    const hSeq = ++_stageHydrateSeq;
    try {
      const { data, error } = await client
        .from("toogin_stage_layouts")
        .select("instrument_type, layout_json, updated_at")
        .eq("uid", uid);
      if (hSeq !== _stageHydrateSeq) return _prefs.stageLayouts || {};
      if (!error && Array.isArray(data) && data.length) {
        if (!_prefs.stageLayouts || typeof _prefs.stageLayouts !== "object") _prefs.stageLayouts = {};
        for (const row of data) {
          if (row && row.instrument_type && row.layout_json && typeof row.layout_json === "object") {
            if (!_stageLayoutDirty[row.instrument_type]) _prefs.stageLayouts[row.instrument_type] = { ...row.layout_json };
          }
        }
        saveLocalPrefs();
        global.dispatchEvent(new CustomEvent("toogin:prefs-changed", { detail: { prefs: _prefs, source: "stage_layouts_db" } }));
      }
    } catch (_) {}
    return _prefs.stageLayouts || {};
  }

  async function fetchBandInstruments(sbClient, uidFilter) {
    const client = sbClient || _sbClient;
    if (!client) return [];
    try {
      let q = client
        .from("toogin_band_instruments")
        .select("*")
        .order("instrument_id", { ascending: true });
      if (uidFilter) q = q.eq("uid", uidFilter);
      const { data, error } = await q;
      if (error || !Array.isArray(data)) return [];
      return data;
    } catch (_) {
      return [];
    }
  }

  function resolveChartForInstrument(song, instType) {
    const s = song || {};
    const t = INSTRUMENT_TYPES.includes(instType) ? instType : getInstrumentType();
    const hasLead = Boolean((s.lead_guitar_chart_url && String(s.lead_guitar_chart_url).trim()) || (s.lead_guitar_chart_text && String(s.lead_guitar_chart_text).trim()));
    const hasBass = Boolean((s.bass_chart_url && String(s.bass_chart_url).trim()) || (s.bass_chart_text && String(s.bass_chart_text).trim()));

    if (t === "Bass" && hasBass) {
      return {
        slot: "bass",
        label: "Bass Chart",
        chartText: s.bass_chart_text || "",
        chartUrl: s.bass_chart_url || "",
        chartRotation: Number(s.bass_chart_rotation || 0),
        rotationColumn: "bass_chart_rotation",
        isFallback: false
      };
    }
    if (t === "Lead Guitar" && hasLead) {
      return {
        slot: "lead_guitar",
        label: "Lead Guitar Chart",
        chartText: s.lead_guitar_chart_text || "",
        chartUrl: s.lead_guitar_chart_url || "",
        chartRotation: Number(s.lead_guitar_chart_rotation || 0),
        rotationColumn: "lead_guitar_chart_rotation",
        isFallback: false
      };
    }
    return {
      slot: "guitar",
      label: (t === "Bass" || t === "Lead Guitar") ? `${t} (Guitar Fallback)` : "Guitar Chart",
      chartText: s.guitar_chart_text || "",
      chartUrl: s.guitar_chart_url || "",
      chartRotation: Number(s.guitar_chart_rotation || 0),
      rotationColumn: "guitar_chart_rotation",
      isFallback: t === "Bass" || t === "Lead Guitar"
    };
  }

  function instrumentTypeMatchesRole(profileType, selectedRole) {
    const p = String(profileType || "").trim().toLowerCase();
    const r = String(selectedRole || "").trim().toLowerCase();
    if (!p || !r) return false;
    if (p === r) return true;
    if (p === "guitar" && (r === "lead guitar" || r === "rhythm guitar")) return true;
    return false;
  }

  function canonicalTuningKey(tuningStr) {
    return resolveTuningInfo(tuningStr).label.toLowerCase();
  }

  function matchInstrumentForSong(instruments, selectedRole, songTuning) {
    const list = Array.isArray(instruments) ? instruments : [];
    const role = INSTRUMENT_TYPES.includes(selectedRole) ? selectedRole : getInstrumentType();
    const targetKey = canonicalTuningKey(songTuning || "E Half Step");
    const candidates = list.filter(inst => instrumentTypeMatchesRole(inst.instrument_type, role));
    if (!candidates.length) {
      return { instrument: null, matchType: "none", tuning: songTuning || "", note: "" };
    }
    const sorted = [...candidates].sort((a, b) => {
      const aExact = String(a.instrument_type || "").toLowerCase() === role.toLowerCase() ? 0 : 1;
      const bExact = String(b.instrument_type || "").toLowerCase() === role.toLowerCase() ? 0 : 1;
      return aExact - bExact;
    });
    for (const inst of sorted) {
      if (inst.primary_tuning && canonicalTuningKey(inst.primary_tuning) === targetKey) {
        return {
          instrument: inst,
          matchType: "primary",
          tuning: inst.primary_tuning,
          note: inst.primary_tuning_note || ""
        };
      }
    }
    for (const inst of sorted) {
      if (inst.secondary_tuning && canonicalTuningKey(inst.secondary_tuning) === targetKey) {
        return {
          instrument: inst,
          matchType: "secondary",
          tuning: inst.secondary_tuning,
          note: inst.secondary_tuning_note || ""
        };
      }
    }
    return {
      instrument: sorted[0],
      matchType: "fallback",
      tuning: sorted[0].primary_tuning || "",
      note: sorted[0].primary_tuning_note || ""
    };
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

    function normalizeSortText(val) {
    return String(val ?? "")
      .trim()
      .replace(/^["'\u201c\u2018(\[]+/, "")
      .replace(/^the\s+(?=\S)/i, "")
      .trim()
      .toLowerCase();
  }

  function compareSortText(a, b) {
    const na = normalizeSortText(a);
    const nb = normalizeSortText(b);
    if (na !== nb) return na.localeCompare(nb, undefined, { numeric: true, sensitivity: "base" });
    return String(a ?? "").trim().localeCompare(String(b ?? "").trim(), undefined, { numeric: true, sensitivity: "base" });
  }

  function tuningSortRank(tuningStr) {
    const raw = String(tuningStr || "").trim();
    if (!raw) return 999;
    const label = resolveTuningInfo(raw).label;
    const idx = CANONICAL_GUITAR_TUNINGS.findIndex(t => t.value === label);
    return idx >= 0 ? idx : 500;
  }

  function compareTuningValues(a, b) {
    const ra = tuningSortRank(a);
    const rb = tuningSortRank(b);
    if (ra !== rb) return ra - rb;
    const la = String(a || "").trim() ? resolveTuningInfo(a).label : "";
    const lb = String(b || "").trim() ? resolveTuningInfo(b).label : "";
    return compareSortText(la, lb);
  }

  function compareNullable(a, b, cmpFn, dir = "asc") {
    const emptyA = a === null || a === undefined || String(a).trim() === "";
    const emptyB = b === null || b === undefined || String(b).trim() === "";
    if (emptyA && emptyB) return 0;
    if (emptyA) return 1;
    if (emptyB) return -1;
    const base = cmpFn(a, b);
    return dir === "desc" ? -base : base;
  }

  function getPageSortState(pageId, defaultKey = "song", defaultDir = "asc") {
    const pid = pageId || _pageId;
    const saved = (_prefs.sorts && typeof _prefs.sorts === "object") ? _prefs.sorts[pid] : null;
    const key = saved && typeof saved.key === "string" && saved.key.trim() ? saved.key.trim() : defaultKey;
    const dir = saved && (saved.dir === "asc" || saved.dir === "desc") ? saved.dir : (defaultDir === "desc" ? "desc" : "asc");
    return { key, dir };
  }

  function setPageSortState(pageId, key, dir = "asc") {
    const pid = pageId || _pageId;
    if (!_prefs.sorts || typeof _prefs.sorts !== "object") _prefs.sorts = {};
    _prefs.sorts[pid] = { key: String(key || "song"), dir: dir === "desc" ? "desc" : "asc" };
    notifyPrefsChanged();
    return _prefs.sorts[pid];
  }

  function togglePageSort(pageId, key, defaultKey = "song", defaultDir = "asc") {
    const cur = getPageSortState(pageId, defaultKey, defaultDir);
    const nextDir = cur.key === key ? (cur.dir === "asc" ? "desc" : "asc") : "asc";
    return setPageSortState(pageId, key, nextDir);
  }

  function renderSortableTh(col, sortState, onclickFn, opts = {}) {
    const label = opts.label !== undefined ? opts.label : col.label;
    const alignRight = Boolean(opts.alignRight);
    const padCls = opts.padCls || "p-2.5";
    if (col.sortable === false || !onclickFn) {
      return `<th class="${padCls} ${alignRight ? "text-right" : ""}">${escapeHtml(label)}</th>`;
    }
    const isAct = Boolean(sortState && sortState.key === col.id);
    const dir = isAct ? sortState.dir : "";
    const arrow = isAct ? (dir === "asc" ? "&#9650;" : "&#9660;") : "&#8693;";
    const arrowStyle = isAct ? "color:var(--primary-cyan,#4ce0e4);opacity:1;" : "opacity:0.35;";
    const ariaSort = isAct ? (dir === "asc" ? "ascending" : "descending") : "none";
    return `<th class="${padCls} ${alignRight ? "text-right" : ""} cursor-pointer select-none whitespace-nowrap hover:text-[#4ce0e4] transition-colors" aria-sort="${ariaSort}" onclick="${onclickFn}('${escapeHtml(col.id)}')" title="Click to sort by ${escapeHtml(label)}"><span class="inline-flex items-center gap-1 ${alignRight ? "justify-end" : ""}"><span>${escapeHtml(label)}</span><span style="font-size:0.62rem;${arrowStyle}">${arrow}</span></span></th>`;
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
          <div style="margin-bottom:1rem;"><label style="display:block;font-size:0.72rem;font-weight:800;text-transform:uppercase;opacity:0.8;margin-bottom:0.35rem;">Current Stage Instrument</label><select id="tooginInstrumentTypeSelect" class="toogin-input" style="width:100%;font-size:0.82rem;font-weight:600;"><option value="Lead Guitar">Lead Guitar</option><option value="Rhythm Guitar">Rhythm Guitar</option><option value="Bass">Bass</option><option value="Drums">Drums</option><option value="Keyboard">Keyboard</option><option value="Other">Other</option></select></div>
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
      document.getElementById("tooginInstrumentTypeSelect").onchange = (e) => {
        _prefs.instrumentType = e.target.value;
        notifyPrefsChanged();
      };
      document.getElementById("tooginTuningModeSelect").onchange = (e) => {
        _prefs.tuningDisplayMode = e.target.value;
        notifyPrefsChanged();
      };
      document.getElementById("tooginGearReset").onclick = () => {
        _prefs.tuningDisplayMode = "sharps_only";
        delete _prefs.columns[_pageId];
        if (_prefs.sorts) delete _prefs.sorts[_pageId];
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
    if (_sbClient && _userId) hydrateStageLayoutsFromDb(_sbClient, _userId);
    if (profile && profile.ui_preferences && typeof profile.ui_preferences === "object") {
      _prefs = {
        ...defaultPrefs(),
        ..._prefs,
        ...profile.ui_preferences,
        columns: {
          ...(_prefs.columns || {}),
          ...(profile.ui_preferences.columns || {})
        },
        stageLayouts: {
          ...(profile.ui_preferences.stageLayouts || {}),
          ...(_prefs.stageLayouts || {})
        },
        sorts: {
          ...(_prefs.sorts || {}),
          ...(profile.ui_preferences.sorts || {})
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
    const instSel = document.getElementById("tooginInstrumentTypeSelect");
    if (instSel) instSel.value = getInstrumentType();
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


  async function fetchAllRows(sb, table, columns = "*", opts = {}) {
    const step = Math.max(100, Number(opts.pageSize) || 1000);
    const orderCol = opts.orderBy || null;
    const ascending = opts.ascending !== false;
    const rows = [];
    let from = 0;

    while (true) {
      let q = sb.from(table).select(columns);
      if (orderCol && typeof q.order === "function") {
        q = q.order(orderCol, { ascending });
      }
      const hasRange = typeof q.range === "function";
      if (hasRange) {
        q = q.range(from, from + step - 1);
      }
      const { data, error } = await q;
      if (error) throw error;
      if (!Array.isArray(data) || data.length === 0) break;
      rows.push(...data);
      if (!hasRange || data.length < step) break;
      from += step;
    }
    return rows;
  }

  global.TooginMusic = {
    fetchAllRows,
    VERSION: "4.2.2",
    CANONICAL_GUITAR_TUNINGS,
    INSTRUMENT_TYPES,
    getInstrumentType,
    setInstrumentType,
    getChartViewMode,
    setChartViewMode,
    getStageLayoutForInstrument,
    setStageLayoutForInstrument,
    hydrateStageLayoutsFromDb,
    fetchBandInstruments,
    resolveChartForInstrument,
    matchInstrumentForSong,
    JAMZONE_KEY_OPTIONS,
    ALL_DROP_TUNINGS,
    escapeHtml,
    sanitizeChartUrl,
    buildTuningOptionsHtml,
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
    normalizeSortText,
    compareSortText,
    tuningSortRank,
    compareTuningValues,
    compareNullable,
    getPageSortState,
    setPageSortState,
    togglePageSort,
    renderSortableTh,
    injectTopRightControls,
    hydrateFromProfile,
    updateAdminHubVisibility,
    openGearModal,
    closeGearModal
  };
})(window);
