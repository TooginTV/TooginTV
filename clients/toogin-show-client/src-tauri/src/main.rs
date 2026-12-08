/* ========================================================================
 * STATEBLOCK HEADER
 * Project: toogin-show-client
 * File: src-tauri/src/main.rs
 * Version: 0.1.3
 * Role: Desktop binary entrypoint delegating to toogin_show_client_lib::run().
 * ======================================================================== */
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    toogin_show_client_lib::run();
}
