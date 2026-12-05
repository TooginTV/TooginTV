/*
================================================================================
STATEBLOCK HEADER
Project: toogintv.com
File: js/components/auth-modal.js
Version: 4.2.0
Role: Reusable Google OAuth + Email/Password Sign-In Modal component
      (Facebook SSO permanently excluded).
Interactions:
  - Uses window.getTooginSupabase().
  - Exposes window.TooginAuthModal.{ensure, open, close, setError}.
Layout: js/components/auth-modal.js
================================================================================
*/
(function (global) {
  "use strict";
  const MODAL_ID = "tooginSharedAuthModal";

  function ensure() {
    let modal = document.getElementById(MODAL_ID);
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = MODAL_ID;
    modal.className = "hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4";
    modal.innerHTML = `<div class="toogin-panel w-full max-w-sm p-5 space-y-4">
      <div class="flex items-center justify-between border-b border-white/10 pb-2">
        <h2 id="${MODAL_ID}_title" class="text-sm font-black text-[#4ce0e4] uppercase">Singer / Crew Sign In</h2>
        <button type="button" id="${MODAL_ID}_close" class="opacity-70 hover:opacity-100 cursor-pointer">&#10005;</button>
      </div>
      <button type="button" id="${MODAL_ID}_google" class="w-full py-2.5 rounded-full bg-white text-zinc-900 font-extrabold text-xs hover:bg-zinc-200 cursor-pointer border border-black/15">Continue with Google</button>
      <div class="text-center text-[11px] opacity-60">or Email / Password</div>
      <form id="${MODAL_ID}_form" class="space-y-2">
        <input id="${MODAL_ID}_email" type="email" required placeholder="Email" class="toogin-input w-full text-xs" />
        <input id="${MODAL_ID}_pass" type="password" required placeholder="Password" class="toogin-input w-full text-xs" />
        <button type="submit" class="btn-pink w-full">Sign In</button>
      </form>
      <div id="${MODAL_ID}_err" class="text-xs text-rose-400 font-mono"></div>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById(`${MODAL_ID}_close`).onclick = close;
    document.getElementById(`${MODAL_ID}_google`).onclick = async () => {
      await global.getTooginSupabase().auth.signInWithOAuth({
        provider: "google", options: { redirectTo: global.location.href }
      });
    };
    document.getElementById(`${MODAL_ID}_form`).onsubmit = async (e) => {
      e.preventDefault();
      setError("");
      const { error } = await global.getTooginSupabase().auth.signInWithPassword({
        email: document.getElementById(`${MODAL_ID}_email`).value.trim(),
        password: document.getElementById(`${MODAL_ID}_pass`).value
      });
      if (error) setError(error.message); else close();
    };
    return modal;
  }

  function setError(msg) {
    const el = document.getElementById(`${MODAL_ID}_err`);
    if (el) el.textContent = msg || "";
  }
  function open(opts = {}) {
    const modal = ensure();
    const t = document.getElementById(`${MODAL_ID}_title`);
    if (t && opts.title) t.textContent = opts.title;
    setError(opts.error || "");
    modal.classList.remove("hidden");
  }
  function close() {
    const modal = document.getElementById(MODAL_ID);
    if (modal) modal.classList.add("hidden");
    setError("");
  }

  global.TooginAuthModal = { ensure, open, close, setError };
})(window);
