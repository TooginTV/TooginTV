/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/signup-modal.js
Version: 4.2.0
Role: Reusable "Sing This!" Karaoke Queue Signup Modal component.
      Displays verbatim Jamzone Key (KEY for regular singers/guests, JAMZONE
      for Band/Admin), Guitar Tuning, and BPM; inserts normalized rows into
      public.toogin_karaoke_queue (zero queue_position/song_name writes).
Interactions:
  - Depends on js/toogin-music.js and window.getTooginSupabase().
  - Exposes window.TooginSignupModal.{ensure, open, close}.
Layout: js/components/signup-modal.js
================================================================================
*/
(function (global) {
  "use strict";
  const MODAL_ID = "tooginSharedSignupModal";
  let _ctx = null;

  function ensure() {
    let modal = document.getElementById(MODAL_ID);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = MODAL_ID;
    modal.className = "hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4";
    modal.innerHTML = `<div class="toogin-panel w-full max-w-md p-5 space-y-4">
      <div class="flex items-center justify-between border-b border-white/10 pb-2.5">
        <h2 class="text-base font-black text-[#4ce0e4]">Sign Up to Sing</h2>
        <button type="button" id="${MODAL_ID}_close" class="opacity-70 hover:opacity-100 cursor-pointer">&#10005;</button>
      </div>
      <form id="${MODAL_ID}_form" class="space-y-3.5">
        <div class="toogin-subcard p-3 space-y-1">
          <div id="${MODAL_ID}_songTitle" class="text-base font-black"></div>
          <div id="${MODAL_ID}_songArtist" class="text-xs opacity-75"></div>
          <div id="${MODAL_ID}_songMeta" class="flex flex-wrap gap-1.5 pt-1 font-mono text-[11px]"></div>
        </div>
        <div>
          <label class="block text-[11px] opacity-75 mb-1">Your Stage Name *</label>
          <input id="${MODAL_ID}_performer" required maxlength="60" placeholder="Enter your name or stage handle" class="toogin-input w-full text-sm font-semibold" />
          <p id="${MODAL_ID}_hint" class="text-[11px] opacity-65 mt-1"></p>
        </div>
        <div class="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
          <button type="button" id="${MODAL_ID}_cancel" class="btn-outline">Cancel</button>
          <button type="submit" id="${MODAL_ID}_submit" class="btn-pink">Add Me to Live Queue</button>
        </div>
      </form>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${MODAL_ID}_close`).onclick = close;
    document.getElementById(`${MODAL_ID}_cancel`).onclick = close;
    document.getElementById(`${MODAL_ID}_form`).onsubmit = handleSubmit;
    return modal;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!_ctx || !_ctx.song) return;
    const s = _ctx.song;
    const songId = Number(s.song_id || s.id);
    const performer = document.getElementById(`${MODAL_ID}_performer`).value.trim();
    if (!performer) return;

    const dup = (_ctx.queueRows || []).find(r =>
      Number(r.song_id) === songId &&
      String(r.performer_name || r.singer_name || "").trim().toLowerCase() === performer.toLowerCase()
    );
    if (dup) { close(); if (_ctx.onToast) _ctx.onToast(`You're already queued for "${s.song_name}"!`); return; }

    const btn = document.getElementById(`${MODAL_ID}_submit`);
    btn.disabled = true;
    try {
      try { localStorage.setItem("toogintv-performer-name", performer); } catch (_) {}
      const sb = _ctx.sb || global.getTooginSupabase();
      if (_ctx.user && performer !== (_ctx.profile?.performer_name || "")) {
        await sb.from("toogin_profiles").update({ performer_name: performer }).eq("id", _ctx.user.id);
      }
      const payload = {
        song_id: songId,
        jamzone_chart_mapping_key: String(s.jamzone_chart_mapping_key || "").trim(),
        performer_name: performer,
        status: "queued"
      };
      if (_ctx.user) payload.user_id = _ctx.user.id;
      const { error } = await sb.from("toogin_karaoke_queue").insert(payload);
      if (error) {
        if (/row-level security|permission|authenticated/i.test(error.message || "")) {
          close();
          if (_ctx.onRequireAuth) _ctx.onRequireAuth("Please sign in to submit a karaoke request.");
          return;
        }
        throw error;
      }
      close();
      if (_ctx.onToast) _ctx.onToast(`Queued! ${performer} — ${s.song_name}`);
      if (_ctx.onQueued) _ctx.onQueued();
    } catch (err) {
      if (_ctx.onToast) _ctx.onToast("Signup failed: " + (err.message || err), true);
    } finally {
      btn.disabled = false;
    }
  }

  function open(ctx) {
    const TM = global.TooginMusic;
    if (!ctx || !ctx.song || !TM) return;
    _ctx = ctx;
    const modal = ensure();
    const s = ctx.song;
    const esc = TM.escapeHtml;
    const jzM = TM.formatJamzoneKey(s.jamzone_chart_mapping_key || "");
    const tune = TM.formatTuningBadge("", s.tuning_offset || "E Half Step");

    document.getElementById(`${MODAL_ID}_songTitle`).textContent = s.song_name || "";
    document.getElementById(`${MODAL_ID}_songArtist`).textContent = s.artist || "";
    document.getElementById(`${MODAL_ID}_songMeta`).innerHTML = `
      ${jzM ? `<span class="badge-pill bg-[#ffb000]/20 text-[#ffb000] border border-[#ffb000]/45">${ctx.isBand ? "JAMZONE" : "KEY"} ${esc(jzM)}</span>` : ""}
      <span class="badge-pill bg-white/10 text-zinc-200">${esc(tune)}</span>
      ${s.bpm != null ? `<span class="badge-pill bg-[#eb74ab]/20 text-[#eb74ab]">${Number(s.bpm)} BPM</span>` : ""}
    `;
    const storedName = (() => { try { return localStorage.getItem("toogintv-performer-name") || ""; } catch (_) { return ""; } })();
    document.getElementById(`${MODAL_ID}_performer`).value = ctx.profile?.performer_name || storedName || "";
    document.getElementById(`${MODAL_ID}_hint`).textContent = ctx.user
      ? `Signed in as ${ctx.user.email}`
      : "Tip: Sign in to track your queue spot automatically.";
    modal.classList.remove("hidden");
    document.getElementById(`${MODAL_ID}_performer`).focus();
  }

  function close() {
    const modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.add("hidden");
  }

  global.TooginSignupModal = { ensure, open, close };
})(window);
