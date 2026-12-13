/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/lyrics-modal.js
Version: 4.3.0
Role: Full-Bleed Live Lyrics Prompter Modal wrapping TooginLyricsPrompter so
  toogintv.com and offline Show Controller open an edge-to-edge (96vw x 94dvh)
  synced LRC prompter with floating translucent header/close pills and zero
  wasted vertical padding.
Interactions:
  - Depends on js/toogin-music.js and js/components/lyrics-prompter.js.
  - Reads public.toogin_lyrics via window.getTooginSupabase().
  - Exposes window.TooginLyricsModal.{ensure, open, close}.
Layout: js/components/lyrics-modal.js
================================================================================
*/
(function (global) {
  "use strict";
  const M = "tooginSharedLyricsModal";
  let _prompter = null;
  let _openSeq = 0;
  let _escWired = false;

  function ensureStyles() {
    if (document.getElementById("toogin-lyrics-modal-v430-style")) return;
    const st = document.createElement("style");
    st.id = "toogin-lyrics-modal-v430-style";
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
  width: min(96vw, 1440px);
  height: 94dvh;
  max-height: 94vh;
  background: #0d0d0d;
  border: 1.5px solid rgba(76, 224, 228, 0.48);
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 0;
  box-shadow: 0 0 36px rgba(0, 0, 0, 0.78), 0 0 18px rgba(235, 116, 171, 0.16);
}
#${M}_float_tl {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(13, 13, 13, 0.76);
  border: 1px solid rgba(76, 224, 228, 0.36);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  max-width: calc(100% - 64px);
}
#${M}_title {
  color: #4ce0e4;
  font-size: 12px;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin: 0;
}
#${M}_sub {
  color: rgba(244, 244, 245, 0.72);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin: 0;
}
#${M}_close {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 25;
  width: 30px;
  height: 30px;
  border-radius: 999px;
  border: 1px solid rgba(235, 116, 171, 0.6);
  background: rgba(13, 13, 13, 0.80);
  color: #eb74ab;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(8px);
}
#${M}_close:hover { background: rgba(235, 116, 171, 0.25); color: #ffffff; }
#${M}_body {
  width: 100%;
  height: 100%;
  flex: 1;
  min-height: 0;
  padding: 46px 10px 10px;
  box-sizing: border-box;
  overflow: hidden;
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
  #${M}_sub { display: none; }
}
#${M}_rig_cue {
  position: absolute;
  left: 12px;
  bottom: 12px;
  z-index: 25;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  max-width: calc(100% - 24px);
  pointer-events: none;
}
#${M}_rig_cue.hidden { display: none !important; }
.tlm-rig-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 10px;
  background: rgba(12, 12, 16, 0.88);
  border: 1.5px solid rgba(76, 224, 228, 0.65);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.6);
  font-size: 11px;
  color: #f4f4f5;
  pointer-events: auto;
}
.tlm-rig-pill.bass { border-color: rgba(235, 116, 171, 0.72); }
.tlm-rig-badge {
  font-family: "Montserrat", sans-serif;
  font-weight: 800;
  font-size: 10px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  padding: 2px 6px;
  border-radius: 999px;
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
    modal.innerHTML = `<div id="${M}_card" role="dialog" aria-modal="true" aria-label="Synced Lyrics">
      <div id="${M}_float_tl">
        <h2 id="${M}_title">Synced Lyrics</h2>
        <p id="${M}_sub"></p>
      </div>
      <button type="button" id="${M}_close" title="Close (Esc)">&#10005;</button>
      <div id="${M}_body"></div>
      <div id="${M}_rig_cue" class="hidden" aria-live="polite"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${M}_close`).onclick = close;
    if (!_escWired) {
      _escWired = true;
      global.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          const m = document.getElementById(M);
          if (m && !m.classList.contains("hidden")) close();
        }
      });
    }
    return modal;
  }

  let _cachedInstruments = null;
  let _instFetchPromise = null;

  function escHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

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

  function renderRigCue(song, instruments) {
    const el = document.getElementById(`${M}_rig_cue`);
    const TM = global.TooginMusic;
    if (!el || !song || !TM || typeof TM.matchInstrumentForSong !== "function") return;
    const list = Array.isArray(instruments) ? instruments : [];
    const curTuning = String(song.tuning_offset || "E Half Step").trim();
    const gMatch = TM.matchInstrumentForSong(list, "Guitar", curTuning);
    const bMatch = TM.matchInstrumentForSong(list, "Bass", curTuning);
    const pills = [];
    if (gMatch && gMatch.instrument) {
      const isSec = gMatch.matchType === "secondary";
      pills.push(`<div class="tlm-rig-pill guitar" style="border-color:${isSec ? "rgba(255,176,0,0.8)" : "rgba(76,224,228,0.72)"}">
        <span class="tlm-rig-badge" style="background:rgba(76,224,228,0.2);color:#4ce0e4;">${isSec ? "ALT GUITAR" : "PICK UP GUITAR"}</span>
        <strong style="color:#fff;">${escHtml(gMatch.instrument.instrument_description)}</strong>
        <span style="color:#ffb000;font-family:monospace;font-weight:700;">${escHtml(gMatch.tuning || curTuning)}</span>
      </div>`);
    }
    if (bMatch && bMatch.instrument) {
      const isSec = bMatch.matchType === "secondary";
      pills.push(`<div class="tlm-rig-pill bass" style="border-color:${isSec ? "rgba(255,176,0,0.8)" : "rgba(235,116,171,0.72)"}">
        <span class="tlm-rig-badge" style="background:rgba(235,116,171,0.22);color:#eb74ab;">${isSec ? "ALT BASS" : "PICK UP BASS"}</span>
        <strong style="color:#fff;">${escHtml(bMatch.instrument.instrument_description)}</strong>
        <span style="color:#ffb000;font-family:monospace;font-weight:700;">${escHtml(bMatch.tuning || curTuning)}</span>
      </div>`);
    }
    if (!pills.length) {
      el.innerHTML = "";
      el.classList.add("hidden");
      return;
    }
    el.innerHTML = pills.join("");
    el.classList.remove("hidden");
  }

  async function open(ctx) {
    if (!ctx || !ctx.song || !global.TooginLyricsPrompter) return;
    const seq = ++_openSeq;
    const modal = ensure();
    const s = ctx.song;
    const TM = global.TooginMusic;
    const sb = ctx.sb || (global.getTooginSupabase ? global.getTooginSupabase() : null);

    document.getElementById(`${M}_title`).textContent = `${s.song_name || "Untitled"}${s.artist ? " — " + s.artist : ""}`;
    const meta = [];
    if (s.jamzone_chart_mapping_key) meta.push(`JZ ${TM.formatJamzoneKey(s.jamzone_chart_mapping_key)}`);
    if (s.tuning_offset) meta.push(s.tuning_offset);
    if (s.bpm != null) meta.push(`${Math.round(Number(s.bpm))} BPM`);
    document.getElementById(`${M}_sub`).textContent = meta.join(" · ");

    if (_prompter) { _prompter.destroy(); _prompter = null; }
    _prompter = global.TooginLyricsPrompter.create(`${M}_body`, {
      showTransport: true,
      countIn: true,
      fullClick: false,
      bpm: s.bpm != null ? Number(s.bpm) : 120
    });
    modal.classList.remove("hidden");
    const initInst = (Array.isArray(ctx.instruments) && ctx.instruments.length)
      ? ctx.instruments
      : (Array.isArray(_cachedInstruments) ? _cachedInstruments : []);
    renderRigCue(s, initInst);
    if (!initInst.length && sb) {
      resolveInstruments(sb, null).then((list) => {
        if (seq === _openSeq && list.length) renderRigCue(s, list);
      });
    }

    if (ctx.lyricsRecord) {
      _prompter.setLyrics(ctx.lyricsRecord, s.bpm || 120);
      return;
    }
    const sid = Number(s.song_id || s.id || 0);
    if (sb && sid > 0) {
      const { data, error } = await sb.from("toogin_lyrics").select("*").eq("song_id", sid)
        .order("variant_label", { ascending: true }).limit(1).maybeSingle();
      if (seq !== _openSeq || !_prompter) return;
      if (error) {
        const sub = document.getElementById(`${M}_sub`);
        if (sub) sub.textContent = "Lyrics load error: " + (error.message || error);
      }
      _prompter.setLyrics(data || null, s.bpm || 120);
    }
  }

  function close() {
    _openSeq += 1;
    if (_prompter) { _prompter.destroy(); _prompter = null; }
    const m = document.getElementById(M);
    if (m) m.classList.add("hidden");
  }

  global.TooginLyricsModal = { ensure, open, close };
})(window);
