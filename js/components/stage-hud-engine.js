/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/stage-hud-engine.js
Version: 4.3.0
Role: 18x12 Widescreen CSS Grid Stage HUD controller for karaoke/obs-stage-4n8v2x6k.html.
  - Snaps automatically to each signed-in user's DB-backed per-instrument
    layout (public.toogin_stage_layouts + localStorage cache) when Current
    Stage Instrument changes.
  - Automatically migrates legacy 12x12 saved layouts proportionally (1.5x)
    onto the 18x12 widescreen grid with zero gaps or overlaps.
  - Persists per-instrument Gear HUD settings including 18x12 widget grid,
    transparent OBS canvas, chart view mode (Picture-first default / Text),
    lyrics visible lines (1, 3, 5, 7, 9, 11), lyrics highlight mode
    (line vs word), and optional OBS transport bar hiding.
  - Mounts modular TooginChartViewer (borderless Picture-first, floating
    edge rotate buttons, Bass/Lead -> Guitar fallback, Standby cues) and
    TooginLyricsPrompter (1-11 lines, Line/Word highlight).
  - Null-safe bindings for Gear Drawer controls so engine and drawer HTML
    remain independently testable and zero-error across staged rollouts.
Interactions:
  - Depends on js/config.js, js/toogin-music.js, js/components/chart-viewer.js,
    js/components/lyrics-prompter.js, js/components/auth-modal.js.
  - Query params: ?source=live|trial, ?inst=..., ?topBg=transparent|void,
    ?preset=stage_rig|classic_5050|chart_focus|obs_transparent|drums_deck,
    ?mode=picture|text, ?lines=1|3|5|7|9|11, ?hl=line|word, ?transport=0|1,
    ?lyrics=0|1, ?meta=0|1, ?chart=0|1, ?cue=0|1, ?queue=0|1.
  - Exposes window.TooginStageHud.{boot, GRID_COLS, GRID_ROWS, WIDGETS,
    VALID_LYRIC_LINES, presetLayout, normalizeLayout}.
Layout: js/components/stage-hud-engine.js
================================================================================
*/
(function (global) {
  "use strict";

  const GRID_COLS = 18;
  const GRID_ROWS = 12;

  const WIDGETS = [
    { id: "lyrics", label: "Lyrics", color: "rgba(235,116,171,0.35)" },
    { id: "meta", label: "Meta", color: "rgba(76,224,228,0.35)" },
    { id: "chart", label: "Chart", color: "rgba(255,176,0,0.35)" },
    { id: "chart_guitar", label: "Guitar", color: "rgba(255,176,0,0.42)" },
    { id: "chart_lead", label: "Lead Gtr", color: "rgba(235,116,171,0.42)" },
    { id: "chart_bass", label: "Bass", color: "rgba(76,224,228,0.42)" },
    { id: "cue", label: "Rig Cue", color: "rgba(52,211,153,0.35)" },
    { id: "queue", label: "Up Next", color: "rgba(129,140,248,0.35)" },
    { id: "jamzone", label: "Jamzone", color: "rgba(168,85,247,0.42)", offlineOnly: true }
  ];

  const VALID_LYRIC_LINES = [1, 3, 5, 7, 9, 11];
  const PRESET_NAMES = ["stage_rig", "classic_5050", "chart_focus", "all_charts", "obs_transparent", "drums_deck", "jamzone_rig"];

  function isJamzoneAvailable() {
    const env = global.__TOOGIN_ENV__ || {};
    return Boolean(global.TooginJamzoneWidget || env.OFFLINE_MODE === true);
  }

  function normalizeLyricLines(val, fallback = 3) {
    const n = parseInt(val, 10);
    return VALID_LYRIC_LINES.includes(n) ? n : fallback;
  }

  function presetLayout(name) {
    if (name === "classic_5050" || name === "obs_transparent") {
      return {
        gridCols: GRID_COLS,
        gridRows: GRID_ROWS,
        preset: name,
        transparentBg: name === "obs_transparent",
        hideLyricsTransport: name === "obs_transparent",
        lyricsVisibleLines: 3,
        lyricsHighlightMode: "line",
        widgets: {
          lyrics: { visible: true, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 5 },
          meta: { visible: true, colStart: 1, colSpan: 18, rowStart: 6, rowSpan: 1 },
          chart: { visible: true, colStart: 1, colSpan: 18, rowStart: 7, rowSpan: 6 },
          cue: { visible: false, colStart: 15, colSpan: 4, rowStart: 7, rowSpan: 3 },
          queue: { visible: false, colStart: 15, colSpan: 4, rowStart: 10, rowSpan: 3 },
          jamzone: { visible: false, colStart: 13, colSpan: 6, rowStart: 7, rowSpan: 6 }
        }
      };
    }
    if (name === "chart_focus") {
      return {
        gridCols: GRID_COLS,
        gridRows: GRID_ROWS,
        preset: "chart_focus",
        transparentBg: false,
        hideLyricsTransport: false,
        lyricsVisibleLines: 3,
        lyricsHighlightMode: "line",
        widgets: {
          meta: { visible: true, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 1 },
          chart: { visible: true, colStart: 1, colSpan: 14, rowStart: 2, rowSpan: 11 },
          cue: { visible: true, colStart: 15, colSpan: 4, rowStart: 2, rowSpan: 5 },
          queue: { visible: true, colStart: 15, colSpan: 4, rowStart: 7, rowSpan: 6 },
          lyrics: { visible: false, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 4 },
          jamzone: { visible: false, colStart: 13, colSpan: 6, rowStart: 2, rowSpan: 11 }
        }
      };
    }
    if (name === "jamzone_rig") {
      return {
        gridCols: GRID_COLS,
        gridRows: GRID_ROWS,
        preset: "jamzone_rig",
        transparentBg: false,
        hideLyricsTransport: false,
        lyricsVisibleLines: 3,
        lyricsHighlightMode: "line",
        widgets: {
          lyrics: { visible: true, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 3 },
          meta: { visible: true, colStart: 1, colSpan: 18, rowStart: 4, rowSpan: 1 },
          chart: { visible: true, colStart: 1, colSpan: 10, rowStart: 5, rowSpan: 8 },
          jamzone: { visible: true, colStart: 11, colSpan: 8, rowStart: 5, rowSpan: 5 },
          cue: { visible: true, colStart: 11, colSpan: 4, rowStart: 10, rowSpan: 3 },
          queue: { visible: true, colStart: 15, colSpan: 4, rowStart: 10, rowSpan: 3 }
        }
      };
    }
    if (name === "all_charts") {
      return {
        gridCols: GRID_COLS,
        gridRows: GRID_ROWS,
        preset: "all_charts",
        transparentBg: false,
        hideLyricsTransport: false,
        lyricsVisibleLines: 3,
        lyricsHighlightMode: "line",
        widgets: {
          meta: { visible: true, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 1 },
          chart_guitar: { visible: true, colStart: 1, colSpan: 6, rowStart: 2, rowSpan: 11 },
          chart_lead: { visible: true, colStart: 7, colSpan: 6, rowStart: 2, rowSpan: 11 },
          chart_bass: { visible: true, colStart: 13, colSpan: 6, rowStart: 2, rowSpan: 11 },
          lyrics: { visible: false, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 3 },
          chart: { visible: false, colStart: 1, colSpan: 14, rowStart: 2, rowSpan: 11 },
          cue: { visible: false, colStart: 15, colSpan: 4, rowStart: 2, rowSpan: 5 },
          queue: { visible: false, colStart: 15, colSpan: 4, rowStart: 7, rowSpan: 6 },
          jamzone: { visible: false, colStart: 13, colSpan: 6, rowStart: 2, rowSpan: 11 }
        }
      };
    }
    if (name === "drums_deck") {
      return {
        gridCols: GRID_COLS,
        gridRows: GRID_ROWS,
        preset: "drums_deck",
        transparentBg: false,
        hideLyricsTransport: false,
        lyricsVisibleLines: 5,
        lyricsHighlightMode: "line",
        widgets: {
          meta: { visible: true, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 2 },
          lyrics: { visible: true, colStart: 1, colSpan: 12, rowStart: 3, rowSpan: 10 },
          queue: { visible: true, colStart: 13, colSpan: 6, rowStart: 3, rowSpan: 10 },
          chart: { visible: false, colStart: 1, colSpan: 14, rowStart: 6, rowSpan: 7 },
          chart_guitar: { visible: false, colStart: 1, colSpan: 6, rowStart: 2, rowSpan: 11 },
          chart_lead: { visible: false, colStart: 7, colSpan: 6, rowStart: 2, rowSpan: 11 },
          chart_bass: { visible: false, colStart: 13, colSpan: 6, rowStart: 2, rowSpan: 11 },
          cue: { visible: false, colStart: 15, colSpan: 4, rowStart: 6, rowSpan: 3 },
          jamzone: { visible: false, colStart: 13, colSpan: 6, rowStart: 3, rowSpan: 10 }
        }
      };
    }
    return {
      gridCols: GRID_COLS,
      gridRows: GRID_ROWS,
      preset: "stage_rig",
      transparentBg: false,
      hideLyricsTransport: false,
      lyricsVisibleLines: 3,
      lyricsHighlightMode: "line",
      widgets: {
        lyrics: { visible: true, colStart: 1, colSpan: 18, rowStart: 1, rowSpan: 4 },
        meta: { visible: true, colStart: 1, colSpan: 18, rowStart: 5, rowSpan: 1 },
        chart: { visible: true, colStart: 1, colSpan: 14, rowStart: 6, rowSpan: 7 },
        chart_guitar: { visible: false, colStart: 1, colSpan: 6, rowStart: 2, rowSpan: 11 },
        chart_lead: { visible: false, colStart: 7, colSpan: 6, rowStart: 2, rowSpan: 11 },
        chart_bass: { visible: false, colStart: 13, colSpan: 6, rowStart: 2, rowSpan: 11 },
        cue: { visible: true, colStart: 15, colSpan: 4, rowStart: 6, rowSpan: 3 },
        queue: { visible: true, colStart: 15, colSpan: 4, rowStart: 9, rowSpan: 4 },
        jamzone: { visible: false, colStart: 13, colSpan: 6, rowStart: 6, rowSpan: 7 }
      }
    };
  }

  function defaultLayoutForInstrument(inst) {
    if (inst === "Drums") return presetLayout("drums_deck");
    if (inst === "Keyboard" || inst === "Other") return presetLayout("classic_5050");
    return presetLayout("stage_rig");
  }

  function scaleLegacy12ColsTo18(colStart12, colSpan12) {
    const s12 = Math.max(1, Math.min(12, colStart12));
    const w12 = Math.max(1, Math.min(13 - s12, colSpan12));
    const start18 = Math.max(1, Math.min(GRID_COLS, Math.round((s12 - 1) * 1.5) + 1));
    const end18 = Math.max(start18, Math.min(GRID_COLS, Math.round((s12 - 1 + w12) * 1.5)));
    return { colStart: start18, colSpan: Math.max(1, end18 - start18 + 1) };
  }

  function normalizeLayout(raw, inst) {
    const base = defaultLayoutForInstrument(inst);
    const src = (raw && typeof raw === "object") ? raw : {};
    const lpPrefs = (global.TooginLyricsPrompter && typeof global.TooginLyricsPrompter.loadPrefs === "function")
      ? global.TooginLyricsPrompter.loadPrefs()
      : { visibleLines: 3, highlightMode: "line" };

    const srcGridCols = parseInt(src.gridCols, 10);
    const isLegacy12 = Boolean(src.widgets) && (!Number.isFinite(srcGridCols) || srcGridCols === 12);

    const out = {
      gridCols: GRID_COLS,
      gridRows: GRID_ROWS,
      preset: PRESET_NAMES.includes(src.preset) ? src.preset : (base.preset || "stage_rig"),
      transparentBg: Boolean(src.transparentBg ?? base.transparentBg),
      hideLyricsTransport: Boolean(src.hideLyricsTransport ?? base.hideLyricsTransport),
      source: src.source === "trial" ? "trial" : "live",
      chartViewMode: src.chartViewMode === "text" ? "text" : "picture",
      lyricsVisibleLines: normalizeLyricLines(src.lyricsVisibleLines, normalizeLyricLines(lpPrefs.visibleLines, base.lyricsVisibleLines || 3)),
      lyricsHighlightMode: (src.lyricsHighlightMode === "word" || src.lyricsHighlightMode === "line")
        ? src.lyricsHighlightMode
        : (lpPrefs.highlightMode === "word" ? "word" : "line"),
      widgets: {}
    };
    for (const w of WIDGETS) {
      const bw = base.widgets[w.id] || { visible: false, colStart: 1, colSpan: 6, rowStart: 2, rowSpan: 11 };
      const sw = (src.widgets && src.widgets[w.id]) || {};
      let rawColStart = parseInt(sw.colStart ?? bw.colStart, 10) || bw.colStart;
      let rawColSpan = parseInt(sw.colSpan ?? bw.colSpan, 10) || bw.colSpan;
      if (isLegacy12 && src.widgets && src.widgets[w.id]) {
        const scaled = scaleLegacy12ColsTo18(rawColStart, rawColSpan);
        rawColStart = scaled.colStart;
        rawColSpan = scaled.colSpan;
      }
      const colStart = Math.max(1, Math.min(GRID_COLS, rawColStart));
      const colSpan = Math.max(1, Math.min(GRID_COLS + 1 - colStart, rawColSpan));
      const rowStart = Math.max(1, Math.min(GRID_ROWS, parseInt(sw.rowStart ?? bw.rowStart, 10) || bw.rowStart));
      const rowSpan = Math.max(1, Math.min(GRID_ROWS + 1 - rowStart, parseInt(sw.rowSpan ?? bw.rowSpan, 10) || bw.rowSpan));
      out.widgets[w.id] = {
        visible: sw.visible !== undefined ? Boolean(sw.visible) : bw.visible,
        colStart, colSpan, rowStart, rowSpan
      };
    }
    return out;
  }

  function boot() {
    const sb = global.getTooginSupabase();
    const TM = global.TooginMusic;
    const esc = (v) => TM.escapeHtml(v);
    const QP = new URLSearchParams(global.location.search);

    let CURRENT_USER = null, IS_BAND = false, MY_INSTRUMENTS = [];
    let QUEUE_SOURCE = (QP.get("source") || "").toLowerCase() === "trial" ? "trial" : "live";
    let LAYOUT = null, ACTIVE_MAP = new Map(), QUEUE_ROWS = [];
    let CURRENT_SONG = null, PREV_SONG = null, LAST_SONG_ID = null;
    let LOAD_SEQ = 0, AUTH_SEQ = 0, INST_SEQ = 0, INITIAL_AUTH_HYDRATED = false;
    let unsubQueueRt = null, unsubUserRt = null, dockTimer = null, copyTimer = null;
    let chartViewer = null, lyricsPrompter = null, multiChartViewers = [];

    const $ = (id) => document.getElementById(id);
    const setPill = (msg) => { const el = $("syncStatusPill"); if (el) el.textContent = msg; };

    function applyQueryOverrides(layout, inst) {
      let next = layout;
      const pr = (QP.get("preset") || "").toLowerCase();
      if (PRESET_NAMES.includes(pr)) next = normalizeLayout(presetLayout(pr), inst);
      const tb = (QP.get("topBg") || "").toLowerCase();
      if (tb === "transparent") next.transparentBg = true;
      else if (tb === "void" || tb === "dark") next.transparentBg = false;
      const m = (QP.get("mode") || "").toLowerCase();
      if (m === "picture" || m === "text") next.chartViewMode = m;
      const qLines = QP.get("lines");
      if (qLines !== null && VALID_LYRIC_LINES.includes(parseInt(qLines, 10))) {
        next.lyricsVisibleLines = parseInt(qLines, 10);
      }
      const qHl = (QP.get("hl") || "").toLowerCase();
      if (qHl === "word" || qHl === "line") next.lyricsHighlightMode = qHl;
      const qTr = QP.get("transport");
      if (qTr === "0" || qTr === "false") next.hideLyricsTransport = true;
      else if (qTr === "1" || qTr === "true") next.hideLyricsTransport = false;
      for (const w of WIDGETS) {
        const v = QP.get(w.id);
        if (v === "1" || v === "true") next.widgets[w.id].visible = true;
        else if (v === "0" || v === "false") next.widgets[w.id].visible = false;
      }
      return next;
    }

    function applyPrompterAndChartPrefs() {
      if (!LAYOUT) return;
      const allViewers = [chartViewer, ...multiChartViewers].filter(Boolean);
      for (const cv of allViewers) {
        if (cv.getViewMode() !== LAYOUT.chartViewMode) cv.setViewMode(LAYOUT.chartViewMode);
      }
      if (lyricsPrompter) {
        if (typeof lyricsPrompter.setVisibleLines === "function" && lyricsPrompter.getVisibleLines() !== LAYOUT.lyricsVisibleLines) {
          lyricsPrompter.setVisibleLines(LAYOUT.lyricsVisibleLines);
        }
        if (typeof lyricsPrompter.setHighlightMode === "function" && lyricsPrompter.getHighlightMode() !== LAYOUT.lyricsHighlightMode) {
          lyricsPrompter.setHighlightMode(LAYOUT.lyricsHighlightMode);
        }
        lyricsPrompter.setTransparent(LAYOUT.transparentBg);
      }
    }

    function loadLayout(applyQuery = false) {
      const inst = TM.getInstrumentType();
      let next = normalizeLayout(TM.getStageLayoutForInstrument(inst), inst);
      if (applyQuery) next = applyQueryOverrides(next, inst);
      LAYOUT = next;
      applyPrompterAndChartPrefs();
      applyGrid();
    }

    function persistLayout() {
      if (!LAYOUT) return;
      const inst = TM.getInstrumentType();
      LAYOUT.gridCols = GRID_COLS;
      LAYOUT.gridRows = GRID_ROWS;
      LAYOUT.source = QUEUE_SOURCE;
      if (chartViewer) LAYOUT.chartViewMode = chartViewer.getViewMode();
      if (lyricsPrompter) {
        if (typeof lyricsPrompter.getVisibleLines === "function") LAYOUT.lyricsVisibleLines = normalizeLyricLines(lyricsPrompter.getVisibleLines(), LAYOUT.lyricsVisibleLines);
        if (typeof lyricsPrompter.getHighlightMode === "function") LAYOUT.lyricsHighlightMode = lyricsPrompter.getHighlightMode() === "word" ? "word" : "line";
      }
      TM.setStageLayoutForInstrument(inst, LAYOUT);
      setPill(CURRENT_USER ? `Synced to DB for ${inst}` : `Saved locally for ${inst}`);
    }

    function syncDrawerControls() {
      const inst = TM.getInstrumentType();
      if ($("dockInstSelect")) $("dockInstSelect").value = inst;
      if ($("selInstDrawer")) $("selInstDrawer").value = inst;
      if ($("selSourceDrawer")) $("selSourceDrawer").value = QUEUE_SOURCE;
      if ($("chkTransparent")) $("chkTransparent").checked = LAYOUT.transparentBg;
      if ($("chkHideTransportDrawer")) $("chkHideTransportDrawer").checked = LAYOUT.hideLyricsTransport;
      if ($("selLyricsLinesDrawer")) $("selLyricsLinesDrawer").value = String(LAYOUT.lyricsVisibleLines);

      const bHlLine = $("btnHlLineDrawer"), bHlWord = $("btnHlWordDrawer");
      if (bHlLine) {
        bHlLine.classList.toggle("active", LAYOUT.lyricsHighlightMode === "line");
        bHlLine.classList.toggle("pink-active", false);
      }
      if (bHlWord) {
        bHlWord.classList.toggle("pink-active", LAYOUT.lyricsHighlightMode === "word");
        bHlWord.classList.toggle("active", false);
      }

      const bChartPic = $("btnChartPicDrawer"), bChartTxt = $("btnChartTxtDrawer");
      if (bChartPic) bChartPic.classList.toggle("active", LAYOUT.chartViewMode === "picture");
      if (bChartTxt) bChartTxt.classList.toggle("pink-active", LAYOUT.chartViewMode === "text");

      document.querySelectorAll("[data-hud-preset]").forEach(b => {
        b.classList.toggle("active", b.getAttribute("data-hud-preset") === LAYOUT.preset);
      if (b.id === "btnPresetJamzoneRig") b.classList.toggle("hidden", !isJamzoneAvailable());
      });
    }

    function applyGrid() {
      syncDrawerControls();

      const bSrc = $("btnQuickSource");
      if (bSrc) {
        bSrc.textContent = QUEUE_SOURCE === "live" ? "Live" : "Trial";
        bSrc.classList.toggle("pink-active", QUEUE_SOURCE === "live");
        bSrc.classList.toggle("active", QUEUE_SOURCE === "trial");
      }

      const bTr = $("btnQuickTrans");
      if (bTr) {
        bTr.textContent = LAYOUT.transparentBg ? "Trans" : "Void";
        bTr.classList.toggle("active", LAYOUT.transparentBg);
      }

      document.body.classList.toggle("hud-transparent", LAYOUT.transparentBg);
      if (lyricsPrompter) lyricsPrompter.setTransparent(LAYOUT.transparentBg);

      for (const w of WIDGETS) {
        const el = $(`w_${w.id}`), cfg = LAYOUT.widgets[w.id];
        if (!el || !cfg) continue;
        const canShow = !w.offlineOnly || isJamzoneAvailable();
        el.classList.toggle("widget-hidden", !(canShow && cfg.visible));
        el.classList.toggle("widget-transparent", LAYOUT.transparentBg && w.id === "lyrics");
        if (w.id === "lyrics") el.classList.toggle("hide-lrc-transport", Boolean(LAYOUT.hideLyricsTransport));
        el.style.gridColumn = `${cfg.colStart} / span ${cfg.colSpan}`;
        el.style.gridRow = `${cfg.rowStart} / span ${cfg.rowSpan}`;
      }
      renderMinimap();
      global.dispatchEvent(new CustomEvent("toogin:hud-grid-applied", { detail: { layout: LAYOUT } }));
    }

    function renderMinimap() {
      const mm = $("gridMinimap");
      if (mm) {
        const availWidgets = WIDGETS.filter(w => !w.offlineOnly || isJamzoneAvailable());
        mm.innerHTML = availWidgets.filter(w => LAYOUT.widgets[w.id].visible).map(w => {
          const c = LAYOUT.widgets[w.id];
          return `<div class="mm-cell" style="grid-column:${c.colStart}/span ${c.colSpan};grid-row:${c.rowStart}/span ${c.rowSpan};background:${w.color};">${esc(w.label)}</div>`;
        }).join("");
      }

      const list = $("widgetCoordList");
      if (!list) return;
      const listWidgets = WIDGETS.filter(w => !w.offlineOnly || isJamzoneAvailable());
      list.innerHTML = listWidgets.map(w => {
        const c = LAYOUT.widgets[w.id];
        return `<div class="flex items-center justify-between gap-1.5 bg-black/30 border border-white/10 rounded-lg px-2 py-1">
          <label class="flex items-center gap-1.5 cursor-pointer font-bold min-w-[74px]">
            <input type="checkbox" data-gw-vis="${w.id}" ${c.visible ? "checked" : ""} class="accent-[#eb74ab]" /><span>${esc(w.label)}</span>
          </label>
          <div class="flex items-center gap-1 font-mono text-[10px]">
            <span class="opacity-60">C</span><input type="number" min="1" max="${GRID_COLS}" value="${c.colStart}" data-gw-c="${w.id}:colStart" class="coord-inp" />
            <span class="opacity-60">W</span><input type="number" min="1" max="${GRID_COLS}" value="${c.colSpan}" data-gw-c="${w.id}:colSpan" class="coord-inp" />
            <span class="opacity-60">R</span><input type="number" min="1" max="${GRID_ROWS}" value="${c.rowStart}" data-gw-c="${w.id}:rowStart" class="coord-inp" />
            <span class="opacity-60">H</span><input type="number" min="1" max="${GRID_ROWS}" value="${c.rowSpan}" data-gw-c="${w.id}:rowSpan" class="coord-inp" />
          </div>
        </div>`;
      }).join("");
      list.querySelectorAll("[data-gw-vis]").forEach(cb => {
        cb.onchange = () => {
          LAYOUT.widgets[cb.getAttribute("data-gw-vis")].visible = cb.checked;
          LAYOUT.preset = "";
          applyGrid(); persistLayout();
        };
      });
      list.querySelectorAll("[data-gw-c]").forEach(inp => {
        inp.onchange = () => {
          const [wid, prop] = inp.getAttribute("data-gw-c").split(":");
          LAYOUT.widgets[wid][prop] = parseInt(inp.value, 10) || 1;
          LAYOUT.preset = "";
          LAYOUT.gridCols = GRID_COLS;
          LAYOUT.gridRows = GRID_ROWS;
          LAYOUT = normalizeLayout(LAYOUT, TM.getInstrumentType());
          applyGrid(); persistLayout();
        };
      });
    }

    function enrichLiveRow(row) {
      const m = ACTIVE_MAP.get(Number(row.song_id)) || {};
      return {
        ...m, ...row, song_id: Number(row.song_id),
        song_name: row.song_name || m.song_name || "Untitled",
        artist: row.artist || m.artist || "",
        singer: String(row.performer_name || row.singer_name || "").trim(),
        jamzone_chart_mapping_key: String(row.jamzone_chart_mapping_key || m.jamzone_chart_mapping_key || "").trim(),
        tuning_offset: row.tuning_offset || m.tuning_offset || "E Half Step",
        bpm: row.bpm != null ? Number(row.bpm) : (m.bpm != null ? Number(m.bpm) : null),
        guitar_chart_text: row.guitar_chart_text || m.guitar_chart_text || "",
        lead_guitar_chart_text: row.lead_guitar_chart_text || m.lead_guitar_chart_text || "",
        bass_chart_text: row.bass_chart_text || m.bass_chart_text || "",
        guitar_chart_url: row.guitar_chart_url || m.guitar_chart_url || "",
        lead_guitar_chart_url: row.lead_guitar_chart_url || m.lead_guitar_chart_url || "",
        bass_chart_url: row.bass_chart_url || m.bass_chart_url || "",
        guitar_chart_rotation: Number(row.guitar_chart_rotation ?? m.guitar_chart_rotation ?? 0),
        lead_guitar_chart_rotation: Number(row.lead_guitar_chart_rotation ?? m.lead_guitar_chart_rotation ?? 0),
        bass_chart_rotation: Number(row.bass_chart_rotation ?? m.bass_chart_rotation ?? 0)
      };
    }

    async function loadStageData() {
      const seq = ++LOAD_SEQ; let chosen = null, rows = [];
      if (QUEUE_SOURCE === "live") {
        const [qRes, aRows] = await Promise.all([
          sb.from("toogin_karaoke_queue").select("*").in("status", ["on_stage", "queued"]).order("created_at", { ascending: true }),
          TM.fetchAllRows(sb, "toogin_active_karaoke", "*").catch(() => null)
        ]);
        if (seq !== LOAD_SEQ) return;
        if (Array.isArray(aRows)) ACTIVE_MAP = new Map(aRows.map(r => [Number(r.song_id), r]));
        rows = (!qRes.error && Array.isArray(qRes.data) ? qRes.data : []).map(enrichLiveRow);
        chosen = rows.find(r => r.status === "on_stage") || rows.find(r => r.status === "queued") || null;
      } else {
        const { data, error } = await sb.from("toogin_tuesday_queue").select("*")
          .in("status", ["on_stage", "prepping", "queued"]).order("id", { ascending: true });
        if (seq !== LOAD_SEQ) return;
        rows = (!error && Array.isArray(data) ? data : []).map(r => ({
          ...r, song_id: Number(r.song_id), singer: r.requested_by || "",
          jamzone_chart_mapping_key: String(r.jamzone_chart_mapping_key || "").trim(),
          tuning_offset: r.tuning_offset || "E Half Step", bpm: r.bpm != null ? Number(r.bpm) : null
        }));
        chosen = rows.find(r => r.status === "on_stage") || rows.find(r => r.status === "prepping") || rows.find(r => r.status === "queued") || null;
      }
      QUEUE_ROWS = rows;
      if (chosen && CURRENT_SONG && Number(chosen.song_id) !== Number(CURRENT_SONG.song_id)) PREV_SONG = CURRENT_SONG;
      const prevId = LAST_SONG_ID;
      CURRENT_SONG = chosen;
      LAST_SONG_ID = chosen ? Number(chosen.song_id) : null;
      if (LAST_SONG_ID !== prevId && lyricsPrompter) {
        lyricsPrompter.reset();
        const b = $("btnQuickPlay");
        if (b) { b.innerHTML = "&#9654; LRC"; b.classList.remove("pink-active"); }
      }
      renderAllWidgets();
      await loadLyrics(seq);
    }

    async function loadLyrics(seq) {
      if (!lyricsPrompter) return;
      if (!CURRENT_SONG || !CURRENT_SONG.song_id) { lyricsPrompter.setLyrics(null, 120); return; }
      const { data } = await sb.from("toogin_lyrics").select("*").eq("song_id", Number(CURRENT_SONG.song_id))
        .order("variant_label", { ascending: true }).limit(1).maybeSingle();
      if (seq !== LOAD_SEQ) return;
      lyricsPrompter.setLyrics(data || null, CURRENT_SONG.bpm || 120);
    }

    function renderAllWidgets() { renderMeta(); renderChart(); renderCue(); renderQueue(); }

    function renderMeta() {
      const badge = $("metaStatusBadge"), singer = $("metaSinger"), songEl = $("metaSong"), artEl = $("metaArtist"), chips = $("metaChips");
      if (!badge || !songEl) return;
      const role = TM.getInstrumentType();
      if (!CURRENT_SONG) {
        badge.textContent = QUEUE_SOURCE === "live" ? "LIVE • STANDBY" : "TECH TRIAL • STANDBY";
        badge.className = "badge-pill bg-[#4ce0e4]/20 text-[#4ce0e4] border border-[#4ce0e4]/45";
        if (singer) singer.classList.add("hidden");
        songEl.textContent = "Standing By...";
        if (artEl) artEl.textContent = "Waiting for next song";
        if (chips) chips.innerHTML = `<span class="badge-pill bg-white/10 text-[#4ce0e4]">${esc(role)}</span>`;
        return;
      }
      const st = CURRENT_SONG.status;
      badge.textContent = st === "on_stage" ? "ON STAGE" : st === "prepping" ? "PREPPING" : "UP NEXT / STANDBY";
      badge.className = st === "on_stage" ? "badge-pill bg-[#eb74ab] text-white" : "badge-pill bg-[#ffb000]/20 text-[#ffb000] border border-[#ffb000]/55";
      if (singer) {
        if (CURRENT_SONG.singer) { singer.textContent = CURRENT_SONG.singer; singer.classList.remove("hidden"); }
        else singer.classList.add("hidden");
      }
      songEl.textContent = CURRENT_SONG.song_name;
      if (artEl) artEl.textContent = CURRENT_SONG.artist || "";
      const list = [`<span class="badge-pill bg-white/10 text-[#4ce0e4]">${esc(role)}</span>`];
      if (CURRENT_SONG.jamzone_chart_mapping_key) list.push(`<span class="badge-pill bg-[#ffb000]/20 text-[#ffb000] border border-[#ffb000]/55">JZ ${esc(TM.formatJamzoneKey(CURRENT_SONG.jamzone_chart_mapping_key))}</span>`);
      if (CURRENT_SONG.tuning_offset) list.push(`<span class="badge-pill bg-white/10 text-zinc-100">${esc(CURRENT_SONG.tuning_offset)}</span>`);
      if (CURRENT_SONG.bpm != null) list.push(`<span class="badge-pill bg-[#eb74ab]/20 text-[#eb74ab] border border-[#eb74ab]/45">${Number(CURRENT_SONG.bpm)} BPM</span>`);
      if (chips) chips.innerHTML = list.join("");
    }

    function renderChart() {
      const allViewers = [chartViewer, ...multiChartViewers].filter(Boolean);
      for (const cv of allViewers) {
        cv.setCanPersist(IS_BAND, sb);
        cv.setSong(CURRENT_SONG, { prevSong: PREV_SONG, isStandby: !CURRENT_SONG || CURRENT_SONG.status !== "on_stage", instruments: MY_INSTRUMENTS });
      }
    }

    function renderCue() {
      const el = $("cueMount"); if (!el) return;
      const role = TM.getInstrumentType();
      const target = CURRENT_SONG || QUEUE_ROWS[0] || null;
      const nextQ = QUEUE_ROWS.find(r => !CURRENT_SONG || Number(r.song_id) !== Number(CURRENT_SONG.song_id)) || null;
      if (!target) {
        el.innerHTML = `<div class="text-[11px] font-['Montserrat'] font-extrabold uppercase text-[#4ce0e4]">Rig Cue (${esc(role)})</div><div class="text-xs font-mono opacity-60 my-auto text-center">No song queued.</div>`;
        return;
      }
      const curM = TM.matchInstrumentForSong(MY_INSTRUMENTS, role, target.tuning_offset || "E Half Step");
      const nextM = nextQ ? TM.matchInstrumentForSong(MY_INSTRUMENTS, role, nextQ.tuning_offset || "E Half Step") : null;
      const swap = Boolean(curM.instrument && nextM?.instrument &&
        (curM.instrument.instrument_id !== nextM.instrument.instrument_id ||
         String(curM.tuning || "").toLowerCase() !== String(nextM.tuning || "").toLowerCase()));
      el.innerHTML = `<div class="space-y-1.5">
        <div class="flex items-center justify-between gap-1">
          <span class="text-[10px] font-['Montserrat'] font-extrabold uppercase tracking-wider text-[#4ce0e4]">Rig Cue &bull; ${esc(role)}</span>
          <span class="badge-pill ${curM.matchType === "secondary" ? "bg-[#ffb000]/20 text-[#ffb000]" : "bg-emerald-500/20 text-emerald-300"}">${esc(curM.matchType === "secondary" ? "Secondary" : curM.matchType === "primary" ? "Primary" : "Tuning")}</span>
        </div>
        ${curM.instrument
          ? `<div class="text-sm font-black text-white leading-tight">${esc(curM.instrument.instrument_description)}</div>
             <div class="font-mono text-xs text-[#ffb000] font-bold">${esc(curM.tuning || target.tuning_offset)}</div>
             ${curM.note ? `<div class="font-mono text-[11px] opacity-85 bg-black/35 rounded p-1.5 border border-white/10">${esc(curM.note)}</div>` : ""}`
          : `<div class="font-mono text-xs text-[#ffb000] font-bold">${esc(target.tuning_offset || "E Half Step")}</div>
             <div class="text-[11px] opacity-65">${CURRENT_USER ? "Add a profile in Band Hub &rarr; Instruments" : "Sign in via Gear for personal rig cues"}</div>`}
      </div>
      ${swap ? `<div class="rounded-lg p-1.5 bg-[#eb74ab]/20 border border-[#eb74ab]/55 text-[11px] font-mono"><strong class="text-[#eb74ab]">NEXT SWAP:</strong> ${esc(nextM.instrument.instrument_description)} (${esc(nextM.tuning)})</div>` : ""}`;
    }

    function renderQueue() {
      const el = $("queueMount"); if (!el) return;
      const up = QUEUE_ROWS.filter(r => !CURRENT_SONG || String(r.id) !== String(CURRENT_SONG.id)).slice(0, 6);
      const hdr = `<div class="flex items-center justify-between text-[10px] font-['Montserrat'] font-extrabold uppercase tracking-wider text-[#4ce0e4] pb-1 border-b border-white/10"><span>Up Next (${up.length})</span><span>Tuning / JZ</span></div>`;
      if (!up.length) { el.innerHTML = hdr + `<div class="text-xs font-mono opacity-55 py-3 text-center">Queue clear</div>`; return; }
      el.innerHTML = hdr + up.map((r, i) => `<div class="flex items-center justify-between gap-2 bg-black/30 rounded-lg px-2 py-1.5 border border-white/10 text-xs">
        <div class="min-w-0">
          <div class="font-bold truncate"><span class="text-[#eb74ab] font-mono mr-1">#${i + 1}</span>${esc(r.song_name)}</div>
          <div class="text-[10px] opacity-70 truncate">${esc(r.singer ? `${r.singer} • ` : "")}${esc(r.artist)}</div>
        </div>
        <div class="text-right font-mono text-[10px] shrink-0">
          <div class="text-[#4ce0e4]">${esc(r.tuning_offset || "")}</div>
          ${r.jamzone_chart_mapping_key ? `<div class="text-[#ffb000] font-bold">JZ ${esc(TM.formatJamzoneKey(r.jamzone_chart_mapping_key))}</div>` : ""}
        </div>
      </div>`).join("");
    }

    async function refreshMyInstruments() {
      const iseq = ++INST_SEQ;
      const fetched = CURRENT_USER ? await TM.fetchBandInstruments(sb, CURRENT_USER.id) : [];
      if (iseq !== INST_SEQ) return;
      MY_INSTRUMENTS = fetched;
      renderAllWidgets();
    }

    async function syncAuth(session) {
      const seq = ++AUTH_SEQ, u = session?.user || null; let prof = null;
      if (u) { const { data } = await sb.from("toogin_profiles").select("*").eq("id", u.id).maybeSingle(); prof = data || null; }
      if (seq !== AUTH_SEQ) return;
      CURRENT_USER = u;
      IS_BAND = Boolean(prof && (prof.is_admin === true || prof.is_band_member === true));
      if ($("accountLabel")) $("accountLabel").textContent = u ? `${prof?.performer_name || u.email} (${IS_BAND ? "BAND" : "USER"})` : "Guest / OBS Read-Only";
      if ($("btnHudSignIn")) $("btnHudSignIn").classList.toggle("hidden", Boolean(u));
      if ($("btnHudSignOut")) $("btnHudSignOut").classList.toggle("hidden", !u);
      if (u) {
        TM.hydrateFromProfile(sb, u, prof);
        await TM.hydrateStageLayoutsFromDb(sb, u.id);
        await refreshMyInstruments();
        if (seq !== AUTH_SEQ) return;
        const keepQuery = !INITIAL_AUTH_HYDRATED;
        INITIAL_AUTH_HYDRATED = true;
        loadLayout(keepQuery);
        setPill(`DB Synced (${TM.getInstrumentType()})`);
        if (unsubUserRt && unsubUserRt._uid !== u.id) {
          unsubUserRt();
          unsubUserRt = null;
        }
        if (!unsubUserRt) {
          const _unsub = TM.subscribeDualRealtime(sb, "stage-hud-user", ["toogin_band_instruments", "toogin_stage_layouts"], async () => {
            if (!CURRENT_USER || CURRENT_USER.id !== u.id) return;
            const drOpen = Boolean($("gearDrawer") && !$("gearDrawer").classList.contains("hidden"));
            if (drOpen) { await refreshMyInstruments(); return; }
            await TM.hydrateStageLayoutsFromDb(sb, u.id);
            await refreshMyInstruments();
            loadLayout(false);
          }, 30000);
          _unsub._uid = u.id;
          unsubUserRt = _unsub;
        }
      } else {
        if (unsubUserRt) { unsubUserRt(); unsubUserRt = null; }
        MY_INSTRUMENTS = []; setPill("Local layout (Sign in for DB sync)"); renderAllWidgets();
      }
    }

    function resubscribeQueue() {
      if (unsubQueueRt) { unsubQueueRt(); unsubQueueRt = null; }
      const tables = QUEUE_SOURCE === "live"
        ? ["toogin_karaoke_queue", "toogin_active_karaoke", "toogin_lyrics"]
        : ["toogin_tuesday_queue", "toogin_lyrics"];
      loadStageData();
      unsubQueueRt = TM.subscribeDualRealtime(sb, `stage-18x12-${QUEUE_SOURCE}`, tables, loadStageData, 12000);
    }

    const onInst = (val) => {
      TM.setInstrumentType(val);
      loadLayout(false);
      renderAllWidgets();
      setPill(`Loaded ${val} layout`);
    };
    const onSrc = (val) => { QUEUE_SOURCE = val === "trial" ? "trial" : "live"; persistLayout(); applyGrid(); resubscribeQueue(); };
    const setLyricLines = (val) => {
      LAYOUT.lyricsVisibleLines = normalizeLyricLines(val, 3);
      applyPrompterAndChartPrefs();
      syncDrawerControls();
      persistLayout();
    };
    const setLyricHl = (mode) => {
      LAYOUT.lyricsHighlightMode = mode === "word" ? "word" : "line";
      applyPrompterAndChartPrefs();
      syncDrawerControls();
      persistLayout();
    };
    const setChartMode = (mode) => {
      LAYOUT.chartViewMode = mode === "text" ? "text" : "picture";
      TM.setChartViewMode(LAYOUT.chartViewMode);
      applyPrompterAndChartPrefs();
      syncDrawerControls();
      persistLayout();
    };
    const toggleDrawer = (e, force = null) => {
      if (e) e.stopPropagation();
      const dr = $("gearDrawer"); if (!dr) return;
      const open = force !== null ? force : dr.classList.contains("hidden");
      dr.classList.toggle("hidden", !open);
      if ($("cornerDock")) $("cornerDock").classList.toggle("revealed", open);
    };
    const togglePlay = (e) => {
      if (e) e.stopPropagation(); if (!lyricsPrompter) return;
      const run = lyricsPrompter.toggle(), b = $("btnQuickPlay");
      if (b) { b.innerHTML = run ? "&#9208; LRC" : "&#9654; LRC"; b.classList.toggle("pink-active", run); }
    };

    const qInst = QP.get("inst");
    if (qInst && TM.INSTRUMENT_TYPES.includes(qInst)) TM.setInstrumentType(qInst);
    lyricsPrompter = global.TooginLyricsPrompter.create("lyricsMount", { showTransport: true, countIn: false, fullClick: false, transparent: false });
    chartViewer = global.TooginChartViewer.create("chartMount", { sb, canPersistRotation: false, compact: true, onToast: setPill });
    const multiChartSpecs = [
      { id: "chartGuitarMount", slot: "guitar" },
      { id: "chartLeadMount", slot: "lead_guitar" },
      { id: "chartBassMount", slot: "bass" }
    ];
    for (const spec of multiChartSpecs) {
      if ($(spec.id)) {
        multiChartViewers.push(global.TooginChartViewer.create(spec.id, {
          sb, canPersistRotation: false, compact: true, lockedSlot: spec.slot, onToast: setPill
        }));
      }
    }

    // Sync inline prompter / chart viewer toggles back into per-instrument Stage HUD layout
    const lMount = $("lyricsMount");
    if (lMount) {
      const syncFromPrompter = () => {
        if (!LAYOUT || !lyricsPrompter) return;
        const n = normalizeLyricLines(lyricsPrompter.getVisibleLines(), LAYOUT.lyricsVisibleLines);
        const hm = lyricsPrompter.getHighlightMode() === "word" ? "word" : "line";
        if (n !== LAYOUT.lyricsVisibleLines || hm !== LAYOUT.lyricsHighlightMode) {
          LAYOUT.lyricsVisibleLines = n;
          LAYOUT.lyricsHighlightMode = hm;
          syncDrawerControls();
          persistLayout();
        }
      };
      lMount.addEventListener("change", () => setTimeout(syncFromPrompter, 0));
      lMount.addEventListener("click", () => setTimeout(syncFromPrompter, 0));
    }
    const cMount = $("chartMount");
    if (cMount) {
      cMount.addEventListener("click", () => setTimeout(() => {
        if (!LAYOUT || !chartViewer) return;
        const vm = chartViewer.getViewMode();
        if (vm !== LAYOUT.chartViewMode) {
          LAYOUT.chartViewMode = vm;
          syncDrawerControls();
          persistLayout();
        }
      }, 0));
    }

    const bind = (id, ev, fn) => { const n = $(id); if (n) n[ev] = fn; };
    bind("dockInstSelect", "onchange", (e) => onInst(e.target.value));
    bind("selInstDrawer", "onchange", (e) => onInst(e.target.value));
    bind("selSourceDrawer", "onchange", (e) => onSrc(e.target.value));
    bind("selLyricsLinesDrawer", "onchange", (e) => setLyricLines(e.target.value));
    bind("btnHlLineDrawer", "onclick", () => setLyricHl("line"));
    bind("btnHlWordDrawer", "onclick", () => setLyricHl("word"));
    bind("btnChartPicDrawer", "onclick", () => setChartMode("picture"));
    bind("btnChartTxtDrawer", "onclick", () => setChartMode("text"));
    bind("chkHideTransportDrawer", "onchange", (e) => { LAYOUT.hideLyricsTransport = e.target.checked; applyGrid(); persistLayout(); });
    bind("btnQuickSource", "onclick", (e) => { e.stopPropagation(); onSrc(QUEUE_SOURCE === "live" ? "trial" : "live"); });
    bind("btnQuickTrans", "onclick", (e) => { e.stopPropagation(); LAYOUT.transparentBg = !LAYOUT.transparentBg; applyGrid(); persistLayout(); });
    bind("chkTransparent", "onchange", (e) => { LAYOUT.transparentBg = e.target.checked; applyGrid(); persistLayout(); });
    bind("btnQuickPlay", "onclick", togglePlay);
    bind("btnGearToggle", "onclick", toggleDrawer);
    bind("btnDrawerClose", "onclick", (e) => toggleDrawer(e, false));
    bind("btnHudSignIn", "onclick", () => global.TooginAuthModal.open({ title: "Stage HUD Sign In" }));
    bind("btnHudSignOut", "onclick", () => sb.auth.signOut());
    bind("btnResetInst", "onclick", () => {
      LAYOUT = normalizeLayout(defaultLayoutForInstrument(TM.getInstrumentType()), TM.getInstrumentType());
      applyPrompterAndChartPrefs();
      applyGrid(); persistLayout();
    });
    bind("btnCopyUrl", "onclick", async () => {
      const u = new URL(global.location.href); u.search = "";
      u.searchParams.set("source", QUEUE_SOURCE);
      u.searchParams.set("inst", TM.getInstrumentType());
      u.searchParams.set("mode", LAYOUT.chartViewMode);
      u.searchParams.set("lines", String(LAYOUT.lyricsVisibleLines));
      u.searchParams.set("hl", LAYOUT.lyricsHighlightMode);
      if (LAYOUT.transparentBg) u.searchParams.set("topBg", "transparent");
      if (LAYOUT.hideLyricsTransport) u.searchParams.set("transport", "0");
      for (const w of WIDGETS) u.searchParams.set(w.id, LAYOUT.widgets[w.id].visible ? "1" : "0");
      const btn = $("btnCopyUrl");
      try {
        await navigator.clipboard.writeText(u.href); clearTimeout(copyTimer);
        btn.textContent = "Copied URL!"; btn.classList.remove("active"); btn.classList.add("pink-active");
        copyTimer = setTimeout(() => { btn.textContent = "Copy OBS URL"; btn.classList.remove("pink-active"); btn.classList.add("active"); }, 2200);
      } catch (_) { prompt("Copy Stage HUD URL:", u.href); }
    });
    bind("cornerDockZone", "onclick", () => {
      const d = $("cornerDock"); if (!d) return;
      d.classList.add("revealed"); clearTimeout(dockTimer);
      dockTimer = setTimeout(() => { if ($("gearDrawer")?.classList.contains("hidden")) d.classList.remove("revealed"); }, 3500);
    });
    document.querySelectorAll("[data-hud-preset]").forEach(b => {
      b.onclick = () => {
        const pr = b.getAttribute("data-hud-preset");
        const nextP = presetLayout(pr);
        // Preserve user's chosen lyrics lines, highlight mode, and chart view across non-OBS presets
        if (LAYOUT) {
          nextP.lyricsVisibleLines = LAYOUT.lyricsVisibleLines;
          nextP.lyricsHighlightMode = LAYOUT.lyricsHighlightMode;
          nextP.chartViewMode = LAYOUT.chartViewMode;
        }
        LAYOUT = normalizeLayout(nextP, TM.getInstrumentType());
        applyPrompterAndChartPrefs();
        applyGrid(); persistLayout();
      };
    });

    global.TooginStageHud.toggleWidget = (wid, force = null) => {
      if (!LAYOUT || !LAYOUT.widgets || !LAYOUT.widgets[wid]) return false;
      const cur = Boolean(LAYOUT.widgets[wid].visible);
      const nextVis = force !== null ? Boolean(force) : !cur;
      LAYOUT.widgets[wid].visible = nextVis;
      LAYOUT.preset = "";
      applyGrid();
      persistLayout();
      return nextVis;
    };
    global.TooginStageHud.isWidgetVisible = (wid) => Boolean(LAYOUT && LAYOUT.widgets && LAYOUT.widgets[wid] && LAYOUT.widgets[wid].visible);
    if (global.TooginJamzoneWidget && typeof global.TooginJamzoneWidget.mountGrid === "function" && $("jamzoneMount")) {
      global.TooginJamzoneWidget.mountGrid($("jamzoneMount"));
    }
    loadLayout(true);
    resubscribeQueue();
    sb.auth.onAuthStateChange((_ev, s) => setTimeout(() => syncAuth(s), 0));
    sb.auth.getSession().then(({ data }) => syncAuth(data ? data.session : null));

    document.addEventListener("click", (e) => {
      const dr = $("gearDrawer"), z = $("cornerDockZone");
      if (dr && !dr.classList.contains("hidden") && !dr.contains(e.target) && (!z || !z.contains(e.target))) toggleDrawer(null, false);
    });
    global.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes((e.target && e.target.tagName) || "")) return;
      if (e.code === "Space") { e.preventDefault(); togglePlay(); }
      else if (e.key === "r" || e.key === "R") { if (lyricsPrompter) lyricsPrompter.reset(); }
      else if (e.key === "[") { if (lyricsPrompter) lyricsPrompter.nudge(-0.5); }
      else if (e.key === "]") { if (lyricsPrompter) lyricsPrompter.nudge(0.5); }
      else if (e.key === "Escape") { toggleDrawer(null, false); global.TooginAuthModal.close(); }
    });
    global.addEventListener("beforeunload", () => {
      if (unsubQueueRt) unsubQueueRt();
      if (unsubUserRt) unsubUserRt();
      if (lyricsPrompter) lyricsPrompter.destroy();
    });
  }

  global.TooginStageHud = { boot, GRID_COLS, GRID_ROWS, WIDGETS, VALID_LYRIC_LINES, presetLayout, normalizeLayout };
})(window);
