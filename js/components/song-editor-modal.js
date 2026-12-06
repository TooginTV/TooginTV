/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/song-editor-modal.js
Version: 4.2.1
Role: Standalone modular Add/Edit Song modal with Rhythm/Guitar, Lead Guitar,
      and Bass chart scans (flanking left/right rotate buttons on every scan),
      structured JSON / ChordPro live text previews, verbatim Jamzone Key
      dropdown, and single-song metadata sync RPC trigger.
Interactions:
  - Depends on js/toogin-music.js (window.TooginMusic) and window.getTooginSupabase().
  - Exposes window.TooginSongEditorModal.{ensure, open, close}.
Layout: js/components/song-editor-modal.js
================================================================================
*/
(function (global) {
  "use strict";
  const M = "tooginSharedSongEditorModal";
  const SLOTS = [
    { id: "guitar", title: "Rhythm / Guitar Scan", txt: "Guitar Text / JSON", col: "text-[#4ce0e4]" },
    { id: "lead_guitar", title: "Lead Guitar Scan", txt: "Lead Guitar Text / JSON", col: "text-[#ffb000]" },
    { id: "bass", title: "Bass Scan", txt: "Bass Text / JSON", col: "text-[#eb74ab]" }
  ];
  let _ctx = null;
  const _rot = { guitar: 0, lead_guitar: 0, bass: 0 };

  function ensure() {
    let modal = document.getElementById(M);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = M;
    modal.className = "hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto";
    modal.innerHTML = `<div class="toogin-panel w-full max-w-5xl p-5 space-y-4 my-auto max-h-[93vh] overflow-y-auto">
      <div class="flex items-center justify-between border-b border-white/10 pb-3">
        <h2 id="${M}_title" class="text-base font-black text-[#4ce0e4]">Add / Edit Song</h2>
        <button type="button" id="${M}_close" class="opacity-70 hover:opacity-100 text-sm cursor-pointer">&#10005;</button>
      </div>
      <form id="${M}_form" class="space-y-4">
        <input type="hidden" id="${M}_id" />
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><label class="block text-[11px] opacity-70 mb-1">Song Name *</label><input id="${M}_name" required class="toogin-input w-full text-xs" /></div>
          <div><label class="block text-[11px] opacity-70 mb-1">Artist *</label><input id="${M}_artist" required class="toogin-input w-full text-xs" /></div>
          <div><label class="block text-[11px] opacity-70 mb-1">Album</label><input id="${M}_album" class="toogin-input w-full text-xs" /></div>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <div><label class="block text-[11px] opacity-70 mb-1">Original Key</label><input id="${M}_orig" placeholder="E, C#m" class="toogin-input w-full text-xs font-mono" /></div>
          <div><label class="block text-[11px] opacity-70 mb-1">Guitar Tuning</label>
            <select id="${M}_tuning" class="toogin-input w-full text-xs">
              <option value="E Half Step">E Half Step</option><option value="E Standard">E Standard</option>
              <option value="Drop D Standard">Drop D Standard</option><option value="Drop D Half Step">Drop D Half Step</option>
              <option value="Drop B">Drop B</option>
            </select>
          </div>
          <div><label class="block text-[11px] opacity-70 mb-1">Preferred Key (#)</label><input id="${M}_pref" placeholder="Auto (#)" class="toogin-input w-full text-xs font-mono" /></div>
          <div><label class="block text-[11px] text-[#ffb000] font-semibold mb-1">Jamzone Key</label><select id="${M}_jz" class="toogin-input w-full text-xs font-mono"></select></div>
          <div><label class="block text-[11px] opacity-70 mb-1">BPM (30-300)</label><input id="${M}_bpm" type="number" step="0.5" min="30" max="300" placeholder="120" class="toogin-input w-full text-xs font-mono" /></div>
          <div><label class="block text-[11px] opacity-70 mb-1">Duration</label><input id="${M}_dur" placeholder="3:45" class="toogin-input w-full text-xs font-mono" /></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
          <div><label class="block text-[11px] opacity-70 mb-1">Spotify URI or Share URL</label><input id="${M}_spotify" placeholder="spotify:track:... or https://open.spotify.com/track/..." class="toogin-input w-full text-xs" /></div>
          <div class="flex flex-wrap items-center gap-3.5 pb-2 text-xs">
            <label class="flex items-center gap-1 cursor-pointer"><input id="${M}_charted" type="checkbox" class="accent-[#4ce0e4]" />Charted</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="${M}_inJz" type="checkbox" class="accent-[#4ce0e4]" />In Jamzone</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="${M}_jzLyr" type="checkbox" class="accent-[#4ce0e4]" />JZ Lyrics</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="${M}_played" type="checkbox" class="accent-[#4ce0e4]" />Played</label>
            <label class="flex items-center gap-1 cursor-pointer"><input id="${M}_ryans" type="checkbox" class="accent-[#eb74ab]" />Ryan's Ver.</label>
          </div>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t border-white/10">
          ${SLOTS.map(s => `<div class="toogin-subcard p-2.5 space-y-2">
            <div class="flex items-center justify-between text-xs"><span class="font-extrabold ${s.col}">${s.title}</span><span id="${M}_rot_${s.id}" class="font-mono text-[11px] font-bold">0\u00B0</span></div>
            <input id="${M}_url_${s.id}" placeholder="https://... image URL" class="toogin-input w-full text-xs" />
            <div class="scan-rot-stage" style="height:210px;min-height:210px;"><div class="scan-rot-img-wrap">
              <button type="button" data-se-rot="${s.id}" data-se-delta="-90" class="scan-rot-btn rot-left" title="Rotate Left 90\u00B0" aria-label="Rotate Left 90 degrees">&#8634;</button>
              <img id="${M}_img_${s.id}" class="hidden" alt="${s.title}" />
              <span id="${M}_empty_${s.id}" class="text-[11px] opacity-60">No scan URL</span>
              <button type="button" data-se-rot="${s.id}" data-se-delta="90" class="scan-rot-btn rot-right" title="Rotate Right 90\u00B0" aria-label="Rotate Right 90 degrees">&#8635;</button></div>
            </div>
          </div>`).join("")}
        </div>
        <details class="toogin-subcard p-3">
          <summary class="text-xs font-extrabold text-[#4ce0e4] cursor-pointer select-none">Text / JSON Charts (Guitar, Lead Guitar, Bass)</summary>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
            ${SLOTS.map(s => `<div class="space-y-1">
              <label class="block text-[11px] opacity-70">${s.txt}</label>
              <textarea id="${M}_txt_${s.id}" rows="6" class="toogin-input w-full font-mono text-xs"></textarea>
              <div id="${M}_prev_${s.id}" class="p-2 rounded bg-black/25 border border-white/10 max-h-40 overflow-y-auto text-xs"></div>
            </div>`).join("")}
          </div>
        </details>
        <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
          <button type="button" id="${M}_sync" class="hidden btn-outline text-[11px]">&#8635; Sync This Song to All Tables</button>
          <div class="flex items-center gap-2 ml-auto">
            <button type="button" id="${M}_cancel" class="btn-outline">Cancel</button>
            <button type="submit" id="${M}_save" class="btn-pink">Save to toogin_jams</button>
          </div>
        </div>
      </form>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${M}_close`).onclick = close;
    document.getElementById(`${M}_cancel`).onclick = close;
    document.getElementById(`${M}_form`).onsubmit = saveForm;
    document.getElementById(`${M}_sync`).onclick = async () => {
      const sid = Number(document.getElementById(`${M}_id`).value);
      if (sid && _ctx?.onSyncSong) await _ctx.onSyncSong(sid);
    };
    const autoPref = () => {
      const TM = global.TooginMusic;
      const orig = document.getElementById(`${M}_orig`).value.trim();
      const tune = document.getElementById(`${M}_tuning`).value;
      if (orig && TM) {
        const info = TM.getOriginalToTuningDelta(orig, tune);
        document.getElementById(`${M}_pref`).value = TM.transposeChordToken(orig, info.semitones, "sharps_only");
      }
    };
    document.getElementById(`${M}_orig`).oninput = autoPref;
    document.getElementById(`${M}_tuning`).onchange = autoPref;
    SLOTS.forEach(s => {
      document.getElementById(`${M}_url_${s.id}`).oninput = () => updateScan(s.id);
      document.getElementById(`${M}_txt_${s.id}`).oninput = () => updateTxt(s.id);
    });
    modal.querySelectorAll("[data-se-rot]").forEach(b => {
      b.onclick = () => {
        const slot = b.getAttribute("data-se-rot");
        _rot[slot] = (_rot[slot] + parseInt(b.getAttribute("data-se-delta"), 10) + 360) % 360;
        updateScan(slot);
      };
    });
    return modal;
  }

  function updateScan(slot) {
    const TM = global.TooginMusic;
    const safe = TM ? TM.sanitizeChartUrl(document.getElementById(`${M}_url_${slot}`).value.trim()) : "";
    const img = document.getElementById(`${M}_img_${slot}`);
    const emp = document.getElementById(`${M}_empty_${slot}`);
    document.getElementById(`${M}_rot_${slot}`).textContent = `${_rot[slot]}\u00B0`;
    if (safe) {
      img.src = safe; img.style.transform = `rotate(${_rot[slot]}deg)`;
      img.classList.remove("hidden"); emp.classList.add("hidden");
    } else {
      img.removeAttribute("src"); img.classList.add("hidden"); emp.classList.remove("hidden");
    }
  }

  function updateTxt(slot) {
    const TM = global.TooginMusic;
    const txt = document.getElementById(`${M}_txt_${slot}`).value;
    document.getElementById(`${M}_prev_${slot}`).innerHTML = txt.trim() && TM
      ? TM.renderChartHtml(txt, 0) : `<span class="opacity-50">Empty</span>`;
  }

  async function saveForm(e) {
    e.preventDefault();
    const TM = global.TooginMusic;
    const sb = _ctx?.sb || global.getTooginSupabase();
    const sid = document.getElementById(`${M}_id`).value;
    const bpmRaw = document.getElementById(`${M}_bpm`).value.trim();
    const bpmNum = bpmRaw ? Number(bpmRaw) : null;
    if (bpmNum !== null && (!Number.isFinite(bpmNum) || bpmNum < 30 || bpmNum > 300)) {
      if (_ctx?.onToast) _ctx.onToast("BPM must be between 30 and 300.", true);
      return;
    }
    const payload = {
      song_name: document.getElementById(`${M}_name`).value.trim(),
      artist: document.getElementById(`${M}_artist`).value.trim(),
      album: document.getElementById(`${M}_album`).value.trim(),
      original_key: document.getElementById(`${M}_orig`).value.trim(),
      tuning_offset: document.getElementById(`${M}_tuning`).value,
      toogin_preferred_key: document.getElementById(`${M}_pref`).value.trim(),
      jamzone_chart_mapping_key: String(document.getElementById(`${M}_jz`).value || "").trim(),
      bpm: bpmNum,
      duration_display: document.getElementById(`${M}_dur`).value.trim(),
      spotify_uri: document.getElementById(`${M}_spotify`).value.trim(),
      is_charted: document.getElementById(`${M}_charted`).checked,
      is_in_jamzone: document.getElementById(`${M}_inJz`).checked,
      jamzone_has_lyrics: document.getElementById(`${M}_jzLyr`).checked,
      has_toogin_played: document.getElementById(`${M}_played`).checked,
      is_ryans_version: document.getElementById(`${M}_ryans`).checked,
      guitar_chart_url: TM.sanitizeChartUrl(document.getElementById(`${M}_url_guitar`).value.trim()),
      lead_guitar_chart_url: TM.sanitizeChartUrl(document.getElementById(`${M}_url_lead_guitar`).value.trim()),
      bass_chart_url: TM.sanitizeChartUrl(document.getElementById(`${M}_url_bass`).value.trim()),
      guitar_chart_text: document.getElementById(`${M}_txt_guitar`).value,
      lead_guitar_chart_text: document.getElementById(`${M}_txt_lead_guitar`).value,
      bass_chart_text: document.getElementById(`${M}_txt_bass`).value,
      guitar_chart_rotation: _rot.guitar,
      lead_guitar_chart_rotation: _rot.lead_guitar,
      bass_chart_rotation: _rot.bass
    };
    const btn = document.getElementById(`${M}_save`);
    if (btn) btn.disabled = true;
    try {
      const { error } = sid
        ? await sb.from("toogin_jams").update(payload).eq("id", Number(sid))
        : await sb.from("toogin_jams").insert(payload);
      if (error) { if (_ctx?.onToast) _ctx.onToast("Save error: " + error.message, true); return; }
      close();
      if (_ctx?.onToast) _ctx.onToast(sid ? "Song updated & propagated" : "Song added to catalog");
      if (_ctx?.onSaved) _ctx.onSaved();
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function open(ctx) {
    const TM = global.TooginMusic;
    _ctx = ctx || {};
    const modal = ensure();
    const s = _ctx.song || null;
    document.getElementById(`${M}_title`).textContent = s ? `Edit Song: ${s.song_name}` : "Add New Song";
    document.getElementById(`${M}_id`).value = s ? s.id : "";
    document.getElementById(`${M}_name`).value = s?.song_name || "";
    document.getElementById(`${M}_artist`).value = s?.artist || "";
    document.getElementById(`${M}_album`).value = s?.album || "";
    document.getElementById(`${M}_orig`).value = s?.original_key || "";
    document.getElementById(`${M}_tuning`).innerHTML = TM.buildTuningOptionsHtml(s?.tuning_offset || "E Half Step");
    document.getElementById(`${M}_pref`).value = s?.toogin_preferred_key || "";
    document.getElementById(`${M}_jz`).innerHTML = TM.buildJamzoneKeyOptionsHtml(s?.jamzone_chart_mapping_key || "");
    document.getElementById(`${M}_bpm`).value = s?.bpm != null ? s.bpm : "";
    document.getElementById(`${M}_dur`).value = s?.duration_display || "";
    document.getElementById(`${M}_spotify`).value = s?.spotify_uri || "";
    document.getElementById(`${M}_charted`).checked = Boolean(s?.is_charted);
    document.getElementById(`${M}_inJz`).checked = Boolean(s?.is_in_jamzone);
    document.getElementById(`${M}_jzLyr`).checked = Boolean(s?.jamzone_has_lyrics);
    document.getElementById(`${M}_played`).checked = Boolean(s?.has_toogin_played);
    document.getElementById(`${M}_ryans`).checked = Boolean(s?.is_ryans_version);
    SLOTS.forEach(sl => {
      document.getElementById(`${M}_url_${sl.id}`).value = s?.[`${sl.id}_chart_url`] || "";
      document.getElementById(`${M}_txt_${sl.id}`).value = s?.[`${sl.id}_chart_text`] || "";
      const r = Number(s?.[`${sl.id}_chart_rotation`]);
      _rot[sl.id] = [0, 90, 180, 270].includes(r) ? r : 0;
      updateScan(sl.id); updateTxt(sl.id);
    });
    document.getElementById(`${M}_sync`).classList.toggle("hidden", !s);
    modal.classList.remove("hidden");
  }

  function close() { const m = document.getElementById(M); if (m) m.classList.add("hidden"); }
  global.TooginSongEditorModal = { ensure, open, close };
})(window);
