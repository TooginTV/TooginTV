/* ========================================================================
 * STATEBLOCK HEADER
 * Project: toogin-show-client
 * File: src-tauri/src/bundle.rs
 * Version: 0.1.2
 * Role: Zero-Lockstep two-phase sealed bundle pipeline — fetches manifest &
 *       bundle.zip from Asgard (:8787), verifies streaming SHA-256, unpacks
 *       into $APPDATA/toogin-bundle/<sha256_12>/ via safe_extract_zip inside
 *       spawn_blocking, and commits active.txt only during STANDBY with
 *       Zero-Delete .backup_<ts> rotation and single-flight RAII guard.
 * Interactions: Called by main.rs (boot, WS watcher, manual IPC sync).
 * Dependencies: reqwest, futures-util, sha2, hex, serde, tokio, crate::security.
 * Layout: projects/toogin-show-client/src-tauri/src/bundle.rs
 * ======================================================================== */
use crate::security::{
    atomic_rename_with_retry, is_valid_sha256_hex, parse_env_bundle_allowlisted, safe_extract_zip,
    truncate_utf8, validate_server_url,
};
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClientConfig {
    pub server_url: String,
    pub default_route: String,
}

impl Default for ClientConfig {
    fn default() -> Self {
        Self {
            server_url: "http://127.0.0.1:8787".to_string(),
            default_route: "/karaoke/obs-stage-4n8v2x6k.html".to_string(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct BundleManifest {
    pub asset_version: String,
    pub bundle_url: String,
    #[serde(default)]
    pub built_at_utc: String,
    #[serde(default)]
    pub web_commit: String,
}

#[derive(Clone, Debug, Serialize)]
pub struct ActiveBundle {
    pub asset_version: String,
    pub bundle_dir: PathBuf,
    pub env_vars: BTreeMap<String, String>,
}

pub struct SingleFlightGuard {
    flag: Arc<AtomicBool>,
}

impl SingleFlightGuard {
    pub fn try_acquire(flag: &Arc<AtomicBool>) -> Option<Self> {
        if flag
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_ok()
        {
            Some(Self {
                flag: Arc::clone(flag),
            })
        } else {
            None
        }
    }
}

impl Drop for SingleFlightGuard {
    fn drop(&mut self) {
        self.flag.store(false, Ordering::SeqCst);
    }
}

fn unix_ts() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn atomic_write_zero_delete(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("mkdir failed: {e}"))?;
    }
    let ts = unix_ts();
    let base_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file");
    let tmp_path = target.with_file_name(format!("{base_name}.tmp_{ts}"));
    {
        let mut f = File::create(&tmp_path).map_err(|e| format!("create tmp failed: {e}"))?;
        f.write_all(bytes).map_err(|e| format!("write tmp failed: {e}"))?;
        f.sync_all().map_err(|e| format!("sync tmp failed: {e}"))?;
    }
    if target.exists() {
        let backup_path = target.with_file_name(format!("{base_name}.backup_{ts}"));
        atomic_rename_with_retry(target, &backup_path)?;
    }
    atomic_rename_with_retry(&tmp_path, target)
}

pub fn load_config(bundle_root: &Path) -> ClientConfig {
    let cfg_path = bundle_root.join("config.json");
    if let Ok(raw) = fs::read_to_string(&cfg_path) {
        if let Ok(cfg) = serde_json::from_str::<ClientConfig>(&raw) {
            if validate_server_url(&cfg.server_url).is_ok() {
                return cfg;
            }
        }
    }
    ClientConfig::default()
}

pub fn save_config(bundle_root: &Path, cfg: &ClientConfig) -> Result<(), String> {
    validate_server_url(&cfg.server_url)?;
    let cfg_path = bundle_root.join("config.json");
    let raw = serde_json::to_vec_pretty(cfg).map_err(|e| e.to_string())?;
    atomic_write_zero_delete(&cfg_path, &raw)
}

pub fn bundle_dir_for_hash(bundle_root: &Path, sha256_hex: &str) -> PathBuf {
    let short: String = sha256_hex.chars().take(12).collect();
    bundle_root.join(short)
}

pub fn load_bundle_from_dir(
    bundle_dir: PathBuf,
    asset_version: String,
    server_url: &str,
) -> Option<ActiveBundle> {
    if !bundle_dir.is_dir() {
        return None;
    }
    let env_raw = fs::read_to_string(bundle_dir.join(".env.bundle")).unwrap_or_default();
    let env_vars = parse_env_bundle_allowlisted(&env_raw, server_url, &asset_version);
    Some(ActiveBundle {
        asset_version,
        bundle_dir,
        env_vars,
    })
}

pub fn read_active_bundle(bundle_root: &Path, server_url: &str) -> Option<ActiveBundle> {
    let ver = fs::read_to_string(bundle_root.join("active.txt"))
        .ok()?
        .trim()
        .to_string();
    if !is_valid_sha256_hex(&ver) {
        return None;
    }
    let dir = bundle_dir_for_hash(bundle_root, &ver);
    load_bundle_from_dir(dir, ver, server_url)
}

pub async fn stage_if_needed(
    bundle_root: &Path,
    server_url: &str,
) -> Result<(String, PathBuf), String> {
    let base = validate_server_url(server_url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|e| format!("http client init: {e}"))?;

    let manifest_url = format!("{base}/api/app/manifest");
    let resp = client
        .get(&manifest_url)
        .send()
        .await
        .map_err(|e| format!("manifest fetch failed: {}", truncate_utf8(&e.to_string(), 160)))?;
    if !resp.status().is_success() {
        return Err(format!("manifest returned HTTP {}", resp.status()));
    }
    let manifest: BundleManifest = resp
        .json()
        .await
        .map_err(|e| format!("manifest parse failed: {}", truncate_utf8(&e.to_string(), 160)))?;

    if !is_valid_sha256_hex(&manifest.asset_version) {
        return Err("server manifest asset_version is not a valid 64-char SHA-256 hex".to_string());
    }

    let target_dir = bundle_dir_for_hash(bundle_root, &manifest.asset_version);
    if target_dir.is_dir() {
        return Ok((manifest.asset_version, target_dir));
    }

    let zip_url = if manifest.bundle_url.starts_with("http://")
        || manifest.bundle_url.starts_with("https://")
    {
        manifest.bundle_url.clone()
    } else {
        format!("{base}{}", manifest.bundle_url)
    };

    let zip_resp = client
        .get(&zip_url)
        .send()
        .await
        .map_err(|e| format!("bundle download failed: {}", truncate_utf8(&e.to_string(), 160)))?;
    if !zip_resp.status().is_success() {
        return Err(format!("bundle.zip returned HTTP {}", zip_resp.status()));
    }

    fs::create_dir_all(bundle_root).map_err(|e| format!("create bundle_root failed: {e}"))?;
    let ts = unix_ts();
    let short: String = manifest.asset_version.chars().take(12).collect();
    let tmp_zip = bundle_root.join(format!("bundle_{short}_{ts}.zip.tmp"));

    let mut hasher = Sha256::new();
    {
        let mut out_f = File::create(&tmp_zip).map_err(|e| format!("create tmp zip failed: {e}"))?;
        let mut stream = zip_resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| format!("stream chunk failed: {e}"))?;
            hasher.update(&bytes);
            out_f
                .write_all(&bytes)
                .map_err(|e| format!("write tmp zip failed: {e}"))?;
        }
        out_f.sync_all().map_err(|e| format!("sync tmp zip failed: {e}"))?;
    }

    let actual_sha = hex::encode(hasher.finalize());
    if !actual_sha.eq_ignore_ascii_case(&manifest.asset_version) {
        let bad_zip = bundle_root.join(format!("bundle_{short}.bad_{ts}.zip"));
        let _ = atomic_rename_with_retry(&tmp_zip, &bad_zip);
        return Err(format!(
            "SHA-256 mismatch: expected {}, got {}",
            truncate_utf8(&manifest.asset_version, 16),
            truncate_utf8(&actual_sha, 16)
        ));
    }

    let stage_tmp = bundle_root.join(format!("{short}.staging_{ts}"));
    let tmp_zip_clone = tmp_zip.clone();
    let stage_tmp_clone = stage_tmp.clone();
    let target_dir_clone = target_dir.clone();
    let root_clone = bundle_root.to_path_buf();

    tokio::task::spawn_blocking(move || -> Result<(), String> {
        safe_extract_zip(&tmp_zip_clone, &stage_tmp_clone)?;
        if target_dir_clone.exists() {
            let backup_dir = root_clone.join(format!("{short}.backup_{ts}"));
            atomic_rename_with_retry(&target_dir_clone, &backup_dir)?;
        }
        atomic_rename_with_retry(&stage_tmp_clone, &target_dir_clone)?;
        let archived_zip = root_clone.join(format!("bundle_{short}.backup_{ts}.zip"));
        let _ = atomic_rename_with_retry(&tmp_zip_clone, &archived_zip);
        Ok(())
    })
    .await
    .map_err(|e| format!("extract worker join error: {e}"))??;

    Ok((manifest.asset_version, target_dir))
}

pub async fn commit_active_pointer(bundle_root: PathBuf, asset_version: String) -> Result<(), String> {
    if !is_valid_sha256_hex(&asset_version) {
        return Err("Refusing to commit invalid asset_version".to_string());
    }
    tokio::task::spawn_blocking(move || {
        let pointer = bundle_root.join("active.txt");
        atomic_write_zero_delete(&pointer, asset_version.as_bytes())
    })
    .await
    .map_err(|e| format!("commit pointer join error: {e}"))?
}
