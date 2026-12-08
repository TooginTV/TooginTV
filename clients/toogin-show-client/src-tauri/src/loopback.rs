/* ========================================================================
 * STATEBLOCK HEADER
 * Project: toogin-show-client
 * File: src-tauri/src/loopback.rs
 * Version: 0.1.2
 * Role: Ephemeral loopback HTTP server (127.0.0.1:0) serving the active
 *       unpacked bundle to Tauri WebViews. Enforces strict Host header check,
 *       302 canonical redirects for /, /hud, /sync, live Cache-Control:
 *       no-store /js/env.local.js, and percent-decoded dunce-jailed files.
 * Interactions: Started by main.rs on boot; shut down via watch channel.
 * Dependencies: axum 0.7, dunce, mime_guess, tokio, crate::{bundle,security}.
 * Layout: projects/toogin-show-client/src-tauri/src/loopback.rs
 * ======================================================================== */
use crate::bundle::ActiveBundle;
use crate::security::{decode_and_validate_uri_path, render_env_local_js};
use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Redirect, Response},
    routing::get,
    Router,
};
use std::sync::Arc;
use tokio::net::TcpListener;
use tokio::sync::{watch, RwLock};

#[derive(Clone)]
pub struct LoopbackState {
    pub active_bundle: Arc<RwLock<Option<ActiveBundle>>>,
    pub port: u16,
}

fn host_header_allowed(headers: &HeaderMap, port: u16) -> bool {
    let Some(raw) = headers.get(header::HOST).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let h = raw.trim().to_ascii_lowercase();
    h == format!("127.0.0.1:{port}") || h == format!("localhost:{port}")
}

async fn redirect_hud(State(st): State<LoopbackState>, headers: HeaderMap) -> Response {
    if !host_header_allowed(&headers, st.port) {
        return StatusCode::FORBIDDEN.into_response();
    }
    Redirect::temporary("/karaoke/obs-stage-4n8v2x6k.html").into_response()
}

async fn redirect_sync(State(st): State<LoopbackState>, headers: HeaderMap) -> Response {
    if !host_header_allowed(&headers, st.port) {
        return StatusCode::FORBIDDEN.into_response();
    }
    Redirect::temporary("/karaoke/sync.html").into_response()
}

async fn serve_env_local_js(State(st): State<LoopbackState>, headers: HeaderMap) -> Response {
    if !host_header_allowed(&headers, st.port) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let guard = st.active_bundle.read().await;
    let body = match guard.as_ref() {
        Some(b) => render_env_local_js(&b.env_vars),
        None => "// No active bundle\nwindow.__TOOGIN_ENV__ = Object.freeze({ OFFLINE_MODE: true });\n"
            .to_string(),
    };
    let mut resp_headers = HeaderMap::new();
    resp_headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/javascript; charset=utf-8"),
    );
    resp_headers.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, no-cache, must-revalidate"),
    );
    (resp_headers, body).into_response()
}

async fn serve_static_asset(
    State(st): State<LoopbackState>,
    headers: HeaderMap,
    Path(raw_path): Path<String>,
) -> Response {
    if !host_header_allowed(&headers, st.port) {
        return StatusCode::FORBIDDEN.into_response();
    }

    let rel = match decode_and_validate_uri_path(&raw_path) {
        Ok(r) => r,
        Err(_) => return StatusCode::BAD_REQUEST.into_response(),
    };

    let bundle_dir = {
        let guard = st.active_bundle.read().await;
        match guard.as_ref() {
            Some(b) => b.bundle_dir.clone(),
            None => return StatusCode::SERVICE_UNAVAILABLE.into_response(),
        }
    };

    let Ok(canon_root) = dunce::canonicalize(&bundle_dir) else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let candidate = canon_root.join(&rel);
    let Ok(canon_target) = dunce::canonicalize(&candidate) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    if !canon_target.starts_with(&canon_root) || !canon_target.is_file() {
        return StatusCode::FORBIDDEN.into_response();
    }

    match tokio::fs::read(&canon_target).await {
        Ok(bytes) => {
            let mime = mime_guess::from_path(&canon_target)
                .first_or_octet_stream()
                .essence_str()
                .to_string();
            let mut resp_headers = HeaderMap::new();
            if let Ok(v) = HeaderValue::from_str(&mime) {
                resp_headers.insert(header::CONTENT_TYPE, v);
            }
            resp_headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
            (resp_headers, bytes).into_response()
        }
        Err(_) => StatusCode::NOT_FOUND.into_response(),
    }
}

pub async fn start_loopback_server(
    active_bundle: Arc<RwLock<Option<ActiveBundle>>>,
    mut shutdown_rx: watch::Receiver<bool>,
) -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("bind 127.0.0.1:0 failed: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("local_addr failed: {e}"))?
        .port();

    let state = LoopbackState {
        active_bundle,
        port,
    };

    let app = Router::new()
        .route("/", get(redirect_hud))
        .route("/hud", get(redirect_hud))
        .route("/sync", get(redirect_sync))
        .route("/js/env.local.js", get(serve_env_local_js))
        .route("/*path", get(serve_static_asset))
        .with_state(state);

    tokio::spawn(async move {
        let _ = axum::serve(listener, app)
            .with_graceful_shutdown(async move {
                let _ = shutdown_rx.changed().await;
            })
            .await;
    });

    Ok(port)
}
