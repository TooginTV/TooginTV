/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/chart-modal.js
Version: 4.3.0
Role: Full-Bleed Zero-Waste Quick-View Chord Chart Modal wrapping
  TooginChartViewer (v4.3.0) so every page on toogintv.com and offline Show
  Controller opens an edge-to-edge (98vw x 96dvh) chart with floating
  translucent controls, true 90°/270° sizing, Esc-to-close, and zero wasted
  header/footer space.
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
  let _escWired = false;

  function ensureModalStyles() {
    if (document.getElementById("toogin-chart-modal-v430-style")) return;
    const st = document.createElement("style");
    st.id = "toogin-chart-modal-v430-style";
    st.textContent = `
#${M} {
  position: fixed;
  inset: 0;
  z-index: 99980;
  background: rgba(0, 0, 0, 0.90);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  box-sizing: border-box;
}
#${M}.hidden { display: none !important; }
#${M}_card {
  position: relative;
  width: min(98vw, 1800px);
  height: 96dvh;
  max-height: 96vh;
  background: #0d0d0d;
  border: 1.5px solid rgba(76, 224, 228, 0.48);
  border-radius: 12px;
  overflow: hidden;
  padding: 0;
  box-shadow: 0 0 36px rgba(0, 0, 0, 0.78), 0 0 18px rgba(76, 224, 228, 0.16);
}
#${M}_body {
  width: 100%;
  height: 100%;
  position: relative;
}
@media (max-width: 640px) {
  #${M} { padding: 0; }
  #${M}_card {
    width: 100vw;
    height: 100dvh;
    max-height: 100vh;
    border-radius: 0;
    border: none;
  }
}
`;
    document.head.appendChild(st);
  }

  function ensure() {
    ensureModalStyles();
    let modal = document.getElementById(M);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = M;
    modal.className = "hidden";
    modal.innerHTML = `<div id="${M}_card" role="dialog" aria-modal="true" aria-label="Chord Chart"><div id="${M}_body"></div></div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    if (!_escWired) {
      _escWired = true;
      global.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          const m = document.getElementById(M);
          if (m && !m.classList.contains("hidden")) {
            const pinOpen = document.querySelector(".toogin-pin-backdrop.open");
            if (!pinOpen) close();
          }
        }
      });
    }
    return modal;
  }

  let _cachedInstruments = null;
  let _instFetchPromise = null;

  async function resolveInstruments(sb, passed) {
    if (Array.isArray(passed) && passed.length) {
      _cachedInstruments = passed;
      return passed;
    }
    if (Array.isArray(_cachedInstruments) && _cachedInstruments.length) {
      return _cachedInstruments;
    }
    if (!sb) return [];
    if (!_instFetchPromise) {
      _instFetchPromise = sb
        .from("toogin_band_instruments")
        .select("*")
        .then(({ data }) => {
          _cachedInstruments = Array.isArray(data) ? data : [];
          return _cachedInstruments;
        })
        .catch(() => [])
        .finally(() => { _instFetchPromise = null; });
    }
    return _instFetchPromise;
  }

  function open(ctx) {
    if (!ctx || !ctx.song || !global.TooginChartViewer) return;
    const modal = ensure();
    const s = ctx.song;
    const TM = global.TooginMusic;
    const sb = ctx.sb || (global.getTooginSupabase ? global.getTooginSupabase() : null);
    const modalTitle = `${s.song_name || "Untitled"}${s.artist ? " — " + s.artist : ""}`;
    const metaParts = [];
    if (s.jamzone_chart_mapping_key) metaParts.push(`JZ ${TM.formatJamzoneKey(s.jamzone_chart_mapping_key)}`);
    if (s.tuning_offset) metaParts.push(s.tuning_offset);
    if (s.bpm != null) metaParts.push(`${Math.round(Number(s.bpm))} BPM`);
    const modalMeta = metaParts.join(" · ");

    if (_viewer && typeof _viewer.destroy === "function") {
      _viewer.destroy();
    }
    _viewer = global.TooginChartViewer.create(`${M}_body`, {
      sb,
      canPersistRotation: Boolean(ctx.canPersistRotation),
      modal: true,
      modalTitle,
      modalMeta,
      onClose: close,
      onRotateSaved: ctx.onRotateSaved,
      onToast: ctx.onToast
    });
    modal.classList.remove("hidden");
    const initialInst = (Array.isArray(ctx.instruments) && ctx.instruments.length)
      ? ctx.instruments
      : (Array.isArray(_cachedInstruments) ? _cachedInstruments : []);
    _viewer.setSong(s, {
      prevSong: ctx.prevSong || null,
      isStandby: ctx.isStandby !== undefined ? Boolean(ctx.isStandby) : true,
      instruments: initialInst,
      modalTitle,
      modalMeta
    });
    if (!initialInst.length && sb) {
      const activeViewer = _viewer;
      resolveInstruments(sb, null).then((list) => {
        if (list.length && _viewer === activeViewer && typeof _viewer.setInstruments === "function") {
          _viewer.setInstruments(list);
        }
      });
    }
  }

  function close() {
    if (_viewer && typeof _viewer.destroy === "function") {
      _viewer.destroy();
    }
    _viewer = null;
    const m = document.getElementById(M);
    if (m) m.classList.add("hidden");
  }

  global.TooginChartModal = { ensure, open, close };
})(window);
