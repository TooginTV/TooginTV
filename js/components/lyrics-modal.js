/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/lyrics-modal.js
Version: 4.2.1
Role: Standalone Live Lyrics Prompter Modal wrapping TooginLyricsPrompter so
      any page can open a full-view synced LRC prompter with customizable
      visible line count (1-11) and Line-by-Line vs Word-by-Word highlighting.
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

  function ensure() {
    let modal = document.getElementById(M);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = M;
    modal.className = "hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-3 overflow-y-auto";
    modal.innerHTML = `<div class="toogin-panel w-full max-w-4xl p-3 sm:p-4 space-y-2.5 my-auto max-h-[95vh] flex flex-col">
      <div class="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div class="min-w-0">
          <h2 id="${M}_title" class="text-sm sm:text-base font-black text-[#4ce0e4] truncate">Synced Lyrics</h2>
          <p id="${M}_sub" class="text-[11px] opacity-75 font-mono truncate"></p>
        </div>
        <button type="button" id="${M}_close" class="opacity-75 hover:opacity-100 text-sm cursor-pointer px-1.5">&#10005;</button>
      </div>
      <div id="${M}_body" class="flex-1 min-h-[300px]"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${M}_close`).onclick = close;
    return modal;
  }

  async function open(ctx) {
    if (!ctx || !ctx.song || !global.TooginLyricsPrompter) return;
    const seq = ++_openSeq;
    const modal = ensure();
    const s = ctx.song;
    const TM = global.TooginMusic;
    const sb = ctx.sb || (global.getTooginSupabase ? global.getTooginSupabase() : null);

    document.getElementById(`${M}_title`).textContent = `${s.song_name || "Untitled"} — ${s.artist || ""}`;
    const meta = [];
    if (s.jamzone_chart_mapping_key) meta.push(`JZ ${TM.formatJamzoneKey(s.jamzone_chart_mapping_key)}`);
    if (s.tuning_offset) meta.push(s.tuning_offset);
    if (s.bpm != null) meta.push(`${Number(s.bpm)} BPM`);
    document.getElementById(`${M}_sub`).textContent = meta.join(" • ");

    if (_prompter) { _prompter.destroy(); _prompter = null; }
    _prompter = global.TooginLyricsPrompter.create(`${M}_body`, {
      showTransport: true,
      countIn: true,
      fullClick: false,
      bpm: s.bpm != null ? Number(s.bpm) : 120
    });
    modal.classList.remove("hidden");

    if (ctx.lyricsRecord) {
      _prompter.setLyrics(ctx.lyricsRecord, s.bpm || 120);
      return;
    }
    const sid = Number(s.song_id || s.id || 0);
    if (sb && sid > 0) {
      const { data } = await sb.from("toogin_lyrics").select("*").eq("song_id", sid)
        .order("variant_label", { ascending: true }).limit(1).maybeSingle();
      if (seq !== _openSeq || !_prompter) return;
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
