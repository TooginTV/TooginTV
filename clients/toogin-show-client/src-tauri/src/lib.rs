/* ========================================================================
 * STATEBLOCK HEADER
 * Project: toogin-show-client
 * File: src-tauri/src/lib.rs
 * Version: 0.1.3
 * Role: Tauri v2 thin-shell Showtime client (Desktop + Android + iOS).
 *       Runs ephemeral jailed loopback HTTP server, watches Asgard WS /ws
 *       with 15s failure cooldown and STANDBY-only bundle activation, and
 *       exposes IPC commands for bootstrap/index.html.
 * ======================================================================== */

mod bundle;
mod loopback;
mod security;

use crate::bundle::{
    commit_active_pointer, load_bundle_from_dir, load_config, read_active_bundle, save_config,
    stage_if_needed, ActiveBundle, ClientConfig, SingleFlightGuard,
};
use crate::loopback::start_loopback_server;
use crate::security::{derive_ws_url, is_valid_sha256_hex, truncate_utf8, validate_server_url};
use futures_util::StreamExt;
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, RunEvent, State};
#[cfg(desktop)]
use tauri::{WebviewUrl, WebviewWindowBuilder};
use tokio::sync::{watch, Mutex, RwLock};
use tokio_tungstenite::tungstenite::Message;
use tracing::{info, warn};

struct ClientState {
    bundle_root: PathBuf,
    loopback_url: String,
    config: Arc<RwLock<ClientConfig>>,
    active_bundle: Arc<RwLock<Option<ActiveBundle>>>,
    pending_bundle: Arc<RwLock<Option<(String, PathBuf)>>>,
    transport_mode: Arc<RwLock<String>>,
    sync_in_flight: Arc<AtomicBool>,
    failed_cooldowns: Arc<Mutex<HashMap<String, Instant>>>,
    shutdown_tx: watch::Sender<bool>,
}

#[derive(Debug, Serialize)]
struct ClientStatus {
    server_url: String,
    loopback_url: String,
    active_version: Option<String>,
    pending_version: Option<String>,
    transport_mode: String,
}

#[tauri::command]
async fn get_client_status(state: State<'_, ClientState>) -> Result<ClientStatus, String> {
    let cfg = state.config.read().await.clone();
    let active_version = state
        .active_bundle
        .read()
        .await
        .as_ref()
        .map(|b| b.asset_version.clone());
    let pending_version = state
        .pending_bundle
        .read()
        .await
        .as_ref()
        .map(|(v, _)| v.clone());
    let transport_mode = state.transport_mode.read().await.clone();
    Ok(ClientStatus {
        server_url: cfg.server_url,
        loopback_url: state.loopback_url.clone(),
        active_version,
        pending_version,
        transport_mode,
    })
}

#[tauri::command]
async fn set_server_url(state: State<'_, ClientState>, url: String) -> Result<String, String> {
    let clean = validate_server_url(&url)?;
    let mut cfg = state.config.write().await;
    cfg.server_url = clean.clone();
    save_config(&state.bundle_root, &cfg)?;
    Ok(clean)
}

async fn perform_sync_and_maybe_commit(
    bundle_root: PathBuf,
    server_url: String,
    active_bundle: Arc<RwLock<Option<ActiveBundle>>>,
    pending_bundle: Arc<RwLock<Option<(String, PathBuf)>>>,
    transport_mode: Arc<RwLock<String>>,
    sync_in_flight: Arc<AtomicBool>,
) -> Result<String, String> {
    let Some(_guard) = SingleFlightGuard::try_acquire(&sync_in_flight) else {
        return Ok("Bundle sync already in progress.".to_string());
    };

    let (ver, dir) = stage_if_needed(&bundle_root, &server_url).await?;
    let mode = transport_mode.read().await.clone();
    if mode.eq_ignore_ascii_case("STANDBY") {
        commit_active_pointer(bundle_root, ver.clone()).await?;
        if let Some(loaded) = load_bundle_from_dir(dir, ver.clone(), &server_url) {
            *active_bundle.write().await = Some(loaded);
        }
        *pending_bundle.write().await = None;
        Ok(format!(
            "Activated sealed bundle {}",
            truncate_utf8(&ver, 12)
        ))
    } else {
        *pending_bundle.write().await = Some((ver.clone(), dir));
        Ok(format!(
            "Staged bundle {} (deferred until STANDBY; current mode: {})",
            truncate_utf8(&ver, 12),
            mode
        ))
    }
}

#[tauri::command]
async fn check_bundle_update(
    app: AppHandle,
    state: State<'_, ClientState>,
) -> Result<String, String> {
    let server_url = state.config.read().await.server_url.clone();
    let msg = perform_sync_and_maybe_commit(
        state.bundle_root.clone(),
        server_url,
        Arc::clone(&state.active_bundle),
        Arc::clone(&state.pending_bundle),
        Arc::clone(&state.transport_mode),
        Arc::clone(&state.sync_in_flight),
    )
    .await?;

    if state.active_bundle.read().await.is_some() {
        if let Some(win) = app.get_webview_window("hud-primary") {
            let target = format!("{}/karaoke/obs-stage-4n8v2x6k.html", state.loopback_url);
            if let Ok(parsed) = target.parse() {
                let _ = win.navigate(parsed);
            }
        }
    }
    Ok(msg)
}

#[cfg(desktop)]
#[tauri::command]
async fn open_secondary_window(
    app: AppHandle,
    state: State<'_, ClientState>,
    label: String,
    route: String,
    title: String,
) -> Result<(), String> {
    let safe_label = match label.as_str() {
        "hud-secondary" | "sync-console" => label,
        _ => return Err("Unsupported window label".to_string()),
    };
    let safe_route = match route.as_str() {
        "/karaoke/obs-stage-4n8v2x6k.html" | "/karaoke/sync.html" | "/karaoke/hub.html" => route,
        _ => return Err("Unsupported local route".to_string()),
    };
    if let Some(existing) = app.get_webview_window(&safe_label) {
        let _ = existing.set_focus();
        return Ok(());
    }
    let url = format!("{}{}", state.loopback_url, safe_route)
        .parse()
        .map_err(|e| format!("invalid loopback url: {e}"))?;
    WebviewWindowBuilder::new(&app, safe_label, WebviewUrl::External(url))
        .title(title)
        .inner_size(1920.0, 1080.0)
        .min_inner_size(1280.0, 720.0)
        .build()
        .map_err(|e| format!("build window failed: {e}"))?;
    Ok(())
}

#[cfg(not(desktop))]
#[tauri::command]
async fn open_secondary_window(
    app: AppHandle,
    state: State<'_, ClientState>,
    _label: String,
    route: String,
    _title: String,
) -> Result<(), String> {
    let safe_route = match route.as_str() {
        "/karaoke/obs-stage-4n8v2x6k.html" | "/karaoke/sync.html" | "/karaoke/hub.html" => route,
        _ => return Err("Unsupported local route".to_string()),
    };
    if let Some(win) = app.get_webview_window("hud-primary") {
        let target = format!("{}{}", state.loopback_url, safe_route)
            .parse()
            .map_err(|e| format!("invalid loopback url: {e}"))?;
        win.navigate(target).map_err(|e| format!("navigate failed: {e}"))?;
    }
    Ok(())
}

fn spawn_ws_watcher(
    bundle_root: PathBuf,
    config: Arc<RwLock<ClientConfig>>,
    active_bundle: Arc<RwLock<Option<ActiveBundle>>>,
    pending_bundle: Arc<RwLock<Option<(String, PathBuf)>>>,
    transport_mode: Arc<RwLock<String>>,
    sync_in_flight: Arc<AtomicBool>,
    failed_cooldowns: Arc<Mutex<HashMap<String, Instant>>>,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    tokio::spawn(async move {
        loop {
            if *shutdown_rx.borrow() {
                break;
            }
            let server_url = config.read().await.server_url.clone();
            let Ok(ws_url) = derive_ws_url(&server_url) else {
                tokio::time::sleep(Duration::from_secs(5)).await;
                continue;
            };

            match tokio_tungstenite::connect_async(&ws_url).await {
                Ok((ws_stream, _)) => {
                    info!("Connected to Show Controller WS: {}", ws_url);
                    let (_write, mut read) = ws_stream.split();
                    loop {
                        tokio::select! {
                            _ = shutdown_rx.changed() => { return; }
                            frame = read.next() => {
                                let Some(Ok(msg)) = frame else { break; };
                                let Message::Text(txt) = msg else { continue; };
                                let Ok(val) = serde_json::from_str::<serde_json::Value>(txt.as_str()) else { continue; };
                                let Some(data) = val.get("data") else { continue; };

                                if let Some(mode) = data.get("mode").and_then(|v| v.as_str()) {
                                    *transport_mode.write().await = mode.to_string();
                                    if mode.eq_ignore_ascii_case("STANDBY") {
                                        let pending = pending_bundle.read().await.clone();
                                        if let Some((p_ver, p_dir)) = pending {
                                            if commit_active_pointer(bundle_root.clone(), p_ver.clone()).await.is_ok() {
                                                if let Some(loaded) = load_bundle_from_dir(p_dir, p_ver, &server_url) {
                                                    *active_bundle.write().await = Some(loaded);
                                                }
                                                *pending_bundle.write().await = None;
                                            }
                                        }
                                    }
                                }

                                if let Some(ver) = data.get("asset_version").and_then(|v| v.as_str()) {
                                    if !is_valid_sha256_hex(ver) {
                                        continue;
                                    }
                                    let active_matches = active_bundle.read().await.as_ref().map(|b| b.asset_version == ver).unwrap_or(false);
                                    let pending_matches = pending_bundle.read().await.as_ref().map(|(v, _)| v == ver).unwrap_or(false);
                                    if active_matches || pending_matches {
                                        continue;
                                    }
                                    {
                                        let map = failed_cooldowns.lock().await;
                                        if let Some(last) = map.get(ver) {
                                            if last.elapsed() < Duration::from_secs(15) {
                                                continue;
                                            }
                                        }
                                    }
                                    let br = bundle_root.clone();
                                    let su = server_url.clone();
                                    let ab = Arc::clone(&active_bundle);
                                    let pb = Arc::clone(&pending_bundle);
                                    let tm = Arc::clone(&transport_mode);
                                    let sf = Arc::clone(&sync_in_flight);
                                    let fc = Arc::clone(&failed_cooldowns);
                                    let ver_owned = ver.to_string();
                                    tokio::spawn(async move {
                                        if let Err(e) = perform_sync_and_maybe_commit(br, su, ab, pb, tm, sf).await {
                                            warn!("WS bundle sync failed for {}: {}", truncate_utf8(&ver_owned, 12), e);
                                            fc.lock().await.insert(ver_owned, Instant::now());
                                        }
                                    });
                                }
                            }
                        }
                    }
                }
                Err(_) => {}
            }

            tokio::select! {
                _ = shutdown_rx.changed() => { break; }
                _ = tokio::time::sleep(Duration::from_secs(3)) => {}
            }
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let _ = tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "toogin_show_client=info".into()),
        )
        .try_init();

    let rt = tokio::runtime::Runtime::new().expect("tokio runtime");
    let app = tauri::Builder::default()
        .setup(move |app| {
            let app_data = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let bundle_root = app_data.join("toogin-bundle");
            let cfg = load_config(&bundle_root);
            let initial_bundle = read_active_bundle(&bundle_root, &cfg.server_url);

            let active_bundle = Arc::new(RwLock::new(initial_bundle));
            let pending_bundle = Arc::new(RwLock::new(None));
            let transport_mode = Arc::new(RwLock::new("STANDBY".to_string()));
            let config = Arc::new(RwLock::new(cfg));
            let sync_in_flight = Arc::new(AtomicBool::new(false));
            let failed_cooldowns = Arc::new(Mutex::new(HashMap::new()));
            let (shutdown_tx, shutdown_rx) = watch::channel(false);

            let port = rt
                .block_on(start_loopback_server(
                    Arc::clone(&active_bundle),
                    shutdown_rx.clone(),
                ))
                .expect("start loopback server");
            let loopback_url = format!("http://127.0.0.1:{port}");

            let _enter = rt.enter();
            spawn_ws_watcher(
                bundle_root.clone(),
                Arc::clone(&config),
                Arc::clone(&active_bundle),
                Arc::clone(&pending_bundle),
                Arc::clone(&transport_mode),
                Arc::clone(&sync_in_flight),
                Arc::clone(&failed_cooldowns),
                shutdown_rx,
            );

            app.manage(ClientState {
                bundle_root,
                loopback_url,
                config,
                active_bundle,
                pending_bundle,
                transport_mode,
                sync_in_flight,
                failed_cooldowns,
                shutdown_tx,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_client_status,
            set_server_url,
            check_bundle_update,
            open_secondary_window
        ])
        .build(tauri::generate_context!())
        .expect("error building Toogin Show Client");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(st) = app_handle.try_state::<ClientState>() {
                let _ = st.shutdown_tx.send(true);
            }
        }
    });
}
