/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/lyrics-editor-modal.js
Version: 4.2.0
Role: Standalone modular Timed LRC Lyrics Database (toogin_lyrics) Editor Modal
      with LRCLIB auto-fetch, .lrc file upload, live parsed preview, offset_ms,
      and BPM override controls.
Interactions:
  - Depends on js/toogin-music.js (window.TooginMusic) and window.getTooginSupabase().
  - Exposes window.TooginLyricsEditorModal.{ensure, open, close}.
Layout: js/components/lyrics-editor-modal.js
================================================================================
*/
(function (global) {
  "use strict";
  const M = "tooginSharedLyricsEditorModal";
  let _ctx = null;

  function ensure() {
    let modal = document.getElementById(M);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = M;
    modal.className = "hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto";
    modal.innerHTML = `<div class="toogin-panel w-full max-w-4xl p-5 space-y-4 my-auto max-h-[92vh] overflow-y-auto">
      <div class="flex items-center justify-between border-b border-white/10 pb-3">
        <div>
          <h2 id="${M}_title" class="text-base font-black text-[#4ce0e4]">Timed Lyrics Editor</h2>
          <p class="text-[11px] opacity-70">Standard <code>[mm:ss.xx]</code> LRC &bull; Prefix backup vocals with <code>[B]</code></p>
        </div>
        <button type="button" id="${M}_close" class="opacity-70 hover:opacity-100 text-sm cursor-pointer">&#10005;</button>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" id="${M}_fetch" class="btn-cyan">Fetch from LRCLIB</button>
        <label class="btn-outline cursor-pointer">Upload .LRC<input id="${M}_file" type="file" accept=".lrc,.txt" class="hidden" /></label>
        <div class="flex flex-wrap items-center gap-2 ml-auto text-xs">
          <select id="${M}_source" class="toogin-input text-xs py-1"><option value="manual">manual</option><option value="lrclib">lrclib</option><option value="whisper_lrc">whisper_lrc</option></select>
          <label class="opacity-75">Offset(ms):</label><input id="${M}_offset" type="number" step="50" value="0" class="toogin-input w-20 font-mono text-xs py-1" />
          <label class="opacity-75">BPM:</label><input id="${M}_bpm" type="number" step="0.5" min="30" max="300" placeholder="Auto" class="toogin-input w-20 font-mono text-xs py-1" />
        </div>
      </div>
      <div id="${M}_status" class="text-xs font-mono text-[#4ce0e4]"></div>
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <textarea id="${M}_raw" rows="14" placeholder="[00:12.40] First line&#10;[00:16.85] [B] Backup vocal" class="toogin-input lg:col-span-2 w-full font-mono text-xs leading-relaxed"></textarea>
        <div class="toogin-subcard p-3 space-y-2 max-h-[320px] overflow-y-auto">
          <div class="text-[11px] font-extrabold uppercase text-[#4ce0e4]">Parsed Preview</div>
          <div id="${M}_preview" class="space-y-1 text-[11px] font-mono"></div>
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
        <span id="${M}_count" class="text-xs font-mono opacity-75">0 timed lines</span>
        <div class="flex items-center gap-2">
          <button type="button" id="${M}_del" class="hidden btn-outline text-[11px]" style="border-color:rgba(244,63,94,0.5);color:#fda4af;">Delete Lyrics</button>
          <button type="button" id="${M}_cancel" class="btn-outline">Cancel</button>
          <button type="button" id="${M}_save" class="btn-pink">Save to toogin_lyrics</button>
        </div>
      </div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${M}_close`).onclick = close;
    document.getElementById(`${M}_cancel`).onclick = close;
    document.getElementById(`${M}_raw`).oninput = updatePreview;
    document.getElementById(`${M}_fetch`).onclick = fetchLrclib;
    document.getElementById(`${M}_save`).onclick = saveLyrics;
    document.getElementById(`${M}_del`).onclick = deleteLyrics;
    document.getElementById(`${M}_file`).onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        document.getElementById(`${M}_raw`).value = String(r.result || "");
        if (/whisper/i.test(f.name)) document.getElementById(`${M}_source`).value = "whisper_lrc";
        document.getElementById(`${M}_status`).textContent = `Loaded file: ${f.name}`;
        updatePreview();
      };
      r.readAsText(f);
    };
    return modal;
  }

  function updatePreview() {
    const TM = global.TooginMusic;
    const parsed = TM.parseLrc(document.getElementById(`${M}_raw`).value);
    document.getElementById(`${M}_count`).textContent = `${parsed.length} timed line(s) parsed`;
    const box = document.getElementById(`${M}_preview`);
    if (!parsed.length) { box.innerHTML = `<div class="opacity-50">No [mm:ss.xx] timestamps parsed yet.</div>`; return; }
    box.innerHTML = parsed.slice(0, 120).map(item => {
      const m = Math.floor(item.t / 60), s = (item.t % 60).toFixed(2).padStart(5, "0");
      const cls = item.backup ? "text-[#eb74ab]" : (item.text ? "" : "opacity-40 italic");
      return `<div class="${cls}"><span class="opacity-55">[${String(m).padStart(2, "0")}:${s}]</span> ${TM.escapeHtml(item.text || "(clear)")}</div>`;
    }).join("");
  }

  let _lrclibSeq = 0;
  let _writeInFlight = false;

  async function fetchLrclib() {
    if (!_ctx?.song) return;
    const seq = ++_lrclibSeq;
    const targetSid = Number(_ctx.song.id || _ctx.song.song_id);
    const st = document.getElementById(`${M}_status`);
    st.textContent = "Searching lrclib.net...";
    try {
      const res = await fetch(`https://lrclib.net/api/search?track_name=${encodeURIComponent(_ctx.song.song_name)}&artist_name=${encodeURIComponent(_ctx.song.artist)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = await res.json();
      if (seq !== _lrclibSeq || !_ctx?.song || Number(_ctx.song.id || _ctx.song.song_id) !== targetSid) return;
      const modalEl = document.getElementById(M);
      if (!modalEl || modalEl.classList.contains("hidden")) return;
      const match = (Array.isArray(list) ? list : []).find(i => i && i.syncedLyrics);
      if (!match) { st.textContent = "No synced LRC found on LRCLIB."; return; }
      document.getElementById(`${M}_raw`).value = match.syncedLyrics;
      document.getElementById(`${M}_source`).value = "lrclib";
      updatePreview();
      st.textContent = `Loaded synced LRC from LRCLIB (${match.albumName || "matched"}). Click Save.`;
    } catch (err) {
      if (seq !== _lrclibSeq) return;
      st.textContent = "LRCLIB fetch failed: " + (err.message || err);
    }
  }

  async function saveLyrics() {
    if (!_ctx?.song || _writeInFlight) return;
    const TM = global.TooginMusic;
    const sb = _ctx.sb || global.getTooginSupabase();
    const song_id = Number(_ctx.song.id || _ctx.song.song_id);
    const raw_lrc = document.getElementById(`${M}_raw`).value;
    const parsed_lines = TM.parseLrc(raw_lrc);
    const offset_ms = parseInt(document.getElementById(`${M}_offset`).value || "0", 10) || 0;
    const bpmRaw = document.getElementById(`${M}_bpm`).value.trim();
    const bpm_override = bpmRaw ? Number(bpmRaw) : null;
    if (bpm_override !== null && (!Number.isFinite(bpm_override) || bpm_override < 30 || bpm_override > 300)) {
      if (_ctx.onToast) _ctx.onToast("BPM override must be 30-300.", true); return;
    }
    _writeInFlight = true;
    const btn = document.getElementById(`${M}_save`);
    if (btn) btn.disabled = true;
    try {
      const { error } = await sb.from("toogin_lyrics").upsert({
        song_id, variant_label: "default", raw_lrc, parsed_lines, offset_ms, bpm_override,
        source: document.getElementById(`${M}_source`).value || "manual", updated_at: new Date().toISOString()
      }, { onConflict: "song_id,variant_label" });
      if (error) { if (_ctx?.onToast) _ctx.onToast("Lyrics save error: " + error.message, true); return; }
      const cbToast = _ctx?.onToast, cbSaved = _ctx?.onSaved;
      close();
      if (cbToast) cbToast(`Saved ${parsed_lines.length} timed lyric line(s)`);
      if (cbSaved) cbSaved();
    } finally {
      _writeInFlight = false;
      if (btn) btn.disabled = false;
    }
  }

  async function deleteLyrics() {
    if (!_ctx?.song || _writeInFlight || !confirm("Delete default timed lyrics for this song?")) return;
    _writeInFlight = true;
    try {
      const sb = _ctx.sb || global.getTooginSupabase();
      const { error } = await sb.from("toogin_lyrics").delete()
        .eq("song_id", Number(_ctx.song.id || _ctx.song.song_id)).eq("variant_label", "default");
      if (error) { if (_ctx?.onToast) _ctx.onToast("Delete error: " + error.message, true); return; }
      const cbToast = _ctx?.onToast, cbSaved = _ctx?.onSaved;
      close();
      if (cbToast) cbToast("Deleted timed lyrics");
      if (cbSaved) cbSaved();
    } finally {
      _writeInFlight = false;
    }
  }

  function open(ctx) {
    if (!ctx || !ctx.song) return;
    _lrclibSeq += 1;
    _ctx = ctx;
    const modal = ensure();
    const s = ctx.song, ex = ctx.existing || null;
    document.getElementById(`${M}_title`).textContent = `Timed Lyrics — ${s.song_name} (${s.artist})`;
    document.getElementById(`${M}_raw`).value = ex?.raw_lrc || "";
    document.getElementById(`${M}_offset`).value = ex?.offset_ms ?? 0;
    document.getElementById(`${M}_bpm`).value = ex?.bpm_override != null ? ex.bpm_override : (s.bpm != null ? s.bpm : "");
    document.getElementById(`${M}_source`).value = ex?.source || "manual";
    document.getElementById(`${M}_status`).textContent = ex ? `Loaded '${ex.variant_label}' (${ex.source})` : "";
    document.getElementById(`${M}_del`).classList.toggle("hidden", !ex);
    updatePreview();
    modal.classList.remove("hidden");
  }

  function close() { const m = document.getElementById(M); if (m) m.classList.add("hidden"); }
  global.TooginLyricsEditorModal = { ensure, open, close };
})(window);
