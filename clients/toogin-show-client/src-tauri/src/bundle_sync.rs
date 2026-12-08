/* ============================================================================
 * STATEBLOCK HEADER
 * Project: toogin-show-client
 * File: projects/toogin-show-client/src-tauri/src/bundle_sync.rs
 * Version: 0.1.0
 * Role: Implements the Zero-Lockstep sealed bundle sync pipeline per
 *   toogin-show-controller CONTRACTS.md §2B:
 *   - Fetches GET /api/app/manifest from Asgard (:8787).
 *   - Downloads /api/app/bundle.zip to a .tmp file, verifies full SHA-256.
 *   - Unpacks atomically into $APPDATA/toogin-bundle/<sha256_12>/ with
 *     Zip-Slip & Windows reserved DOS filename guards (Zero-Delete).
 *   - Parses .env.bundle into a live HashMap for runtime env unloading.
 * Interactions:
 *   - Called by src/main.rs on boot and standby sync commands.
 *   - Feeds active bundle directory & env map into src/local_server.rs.
 * Dependencies: reqwest, futures-util, sha2, hex, zip, serde, serde_json.
 * Layout: projects/toogin-show-client/src-tauri/src/bundle_sync.rs
 * ============================================================================ */

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use zip::ZipArchive;

const RESERVED_DOS_NAMES: &[&str] = &[
    "con", "prn", "aux", "nul",
    "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9",
    "lpt1", "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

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
    pub env_vars: HashMap<String, String>,
    pub from_cache: bool,
}

fn unix_ts() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn truncate_utf8(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

/// Zero-Delete atomic write: writes to `.tmp_<ts>`, rotates existing file to `.backup_<ts>`, then renames.
pub fn atomic_write_zero_delete(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("mkdir failed: {e}"))?;
    }
    let ts = unix_ts();
    let tmp_path = target.with_file_name(format!(
        "{}.tmp_{}",
        target.file_name().and_then(|n| n.to_str()).unwrap_or("file"),
        ts
    ));
    {
        let mut f = File::create(&tmp_path).map_err(|e| format!("create tmp failed: {e}"))?;
        f.write_all(bytes).map_err(|e| format!("write tmp failed: {e}"))?;
        f.sync_all().map_err(|e| format!("sync tmp failed: {e}"))?;
    }
    if target.exists() {
        let backup_path = target.with_file_name(format!(
            "{}.backup_{}",
            target.file_name().and_then(|n| n.to_str()).unwrap_or("file"),
            ts
        ));
        fs::rename(target, &backup_path).map_err(|e| format!("backup rotate failed: {e}"))?;
    }
    fs::rename(&tmp_path, target).map_err(|e| format!("atomic rename failed: {e}"))?;
    Ok(())
}

pub fn load_config(bundle_root: &Path) -> ClientConfig {
    let cfg_path = bundle_root.join("config.json");
    if let Ok(raw) = fs::read_to_string(&cfg_path) {
        if let Ok(cfg) = serde_json::from_str::<ClientConfig>(&raw) {
            return cfg;
        }
    }
    ClientConfig::default()
}

pub fn save_config(bundle_root: &Path, cfg: &ClientConfig) -> Result<(), String> {
    let cfg_path = bundle_root.join("config.json");
    let raw = serde_json::to_vec_pretty(cfg).map_err(|e| e.to_string())?;
    atomic_write_zero_delete(&cfg_path, &raw)
}

pub fn read_active_version(bundle_root: &Path) -> Option<String> {
    let raw = fs::read_to_string(bundle_root.join("active.txt")).ok()?;
    let trimmed = raw.trim().to_string();
    if trimmed.len() >= 12 {
        Some(trimmed)
    } else {
        None
    }
}

pub fn bundle_dir_for_hash(bundle_root: &Path, sha256_hex: &str) -> PathBuf {
    let short: String = sha256_hex.chars().take(12).collect();
    bundle_root.join(short)
}

/// Parses `.env.bundle` (key=value) into a clean map, overriding any stale env values.
pub fn parse_env_bundle(bundle_dir: &Path, server_url: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    let base = server_url.trim_end_matches('/');
    let ws_url = if let Some(rest) = base.strip_prefix("https://") {
        format!("wss://{rest}/ws")
    } else if let Some(rest) = base.strip_prefix("http://") {
        format!("ws://{rest}/ws")
    } else {
        format!("ws://{base}/ws")
    };

    // Contract defaults derived from the connected Asgard server URL
    map.insert("SHOW_CTRL_BASE_URL".to_string(), base.to_string());
    map.insert("SHOW_CTRL_WS_URL".to_string(), ws_url);
    map.insert("OFFLINE_MODE".to_string(), "true".to_string());

    let env_path = bundle_dir.join(".env.bundle");
    if let Ok(content) = fs::read_to_string(&env_path) {
        for raw_line in content.lines() {
            let line = raw_line.trim();
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if let Some((k, v)) = line.split_once('=') {
                let key = k.trim();
                let val = v.trim().trim_matches('"').trim_matches('\'');
                if !key.is_empty() {
                    map.insert(key.to_string(), val.to_string());
                }
            }
        }
    }
    map
}

fn validate_rel_path(rel: &Path) -> Result<(), String> {
    for comp in rel.components() {
        match comp {
            std::path::Component::Normal(os) => {
                let seg = os.to_str().ok_or("non-UTF8 zip entry path")?;
                let stem = seg.split('.').next().unwrap_or("").to_ascii_lowercase();
                if RESERVED_DOS_NAMES.contains(&stem.as_str()) {
                    return Err(format!("Blocked Windows reserved DOS name in bundle: {seg}"));
                }
            }
            _ => return Err(format!("Blocked unsafe zip entry path: {}", rel.display())),
        }
    }
    Ok(())
}

fn unpack_zip_atomic(zip_path: &Path, bundle_root: &Path, sha256_hex: &str) -> Result<PathBuf, String> {
    let final_dir = bundle_dir_for_hash(bundle_root, sha256_hex);
    let ts = unix_ts();
    let staging_dir = bundle_root.join(format!("_unpack_{}_{}", &sha256_hex[..12.min(sha256_hex.len())], ts));
    fs::create_dir_all(&staging_dir).map_err(|e| format!("create staging dir failed: {e}"))?;

    let file = File::open(zip_path).map_err(|e| format!("open zip failed: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("invalid zip archive: {e}"))?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| format!("zip index {i}: {e}"))?;
        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| format!("Zip-Slip path rejected in entry #{i}"))?
            .to_path_buf();
        validate_rel_path(&enclosed)?;

        let out_path = staging_dir.join(&enclosed);
        if entry.is_dir() {
            fs::create_dir_all(&out_path).map_err(|e| format!("mkdir {}: {e}", out_path.display()))?;
        } else {
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("mkdir parent: {e}"))?;
            }
            let mut out_file = File::create(&out_path).map_err(|e| format!("create {}: {e}", out_path.display()))?;
            io::copy(&mut entry, &mut out_file).map_err(|e| format!("extract {}: {e}", out_path.display()))?;
        }
    }

    if final_dir.exists() {
        let backup_dir = bundle_root.join(format!(
            "{}.backup_{}",
            final_dir.file_name().and_then(|n| n.to_str()).unwrap_or("bundle"),
            ts
        ));
        fs::rename(&final_dir, &backup_dir).map_err(|e| format!("rotate existing bundle dir failed: {e}"))?;
    }
    fs::rename(&staging_dir, &final_dir).map_err(|e| format!("promote unpacked bundle failed: {e}"))?;
    Ok(final_dir)
}

/// Syncs with Asgard `:8787/api/app/manifest`. Falls back to cached active bundle if offline.
pub async fn sync_or_load_cached(bundle_root: &Path, server_url: &str) -> Result<ActiveBundle, String> {
    fs::create_dir_all(bundle_root).map_err(|e| format!("create bundle root failed: {e}"))?;
    let base = server_url.trim_end_matches('/');

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(4))
        .timeout(Duration::from_secs(45))
        .build()
        .map_err(|e| format!("http client build failed: {e}"))?;

    let manifest_url = format!("{base}/api/app/manifest");
    match client.get(&manifest_url).send().await {
        Ok(resp) if resp.status().is_success() => {
            let manifest: BundleManifest = resp
                .json()
                .await
                .map_err(|e| format!("invalid manifest JSON: {e}"))?;

            let expected_hash = manifest.asset_version.trim().to_ascii_lowercase();
            if expected_hash.len() < 12 {
                return Err("Manifest returned invalid asset_version hash".to_string());
            }

            let active = read_active_version(bundle_root);
            let target_dir = bundle_dir_for_hash(bundle_root, &expected_hash);

            if active.as_deref() == Some(expected_hash.as_str()) && target_dir.is_dir() {
                let env_vars = parse_env_bundle(&target_dir, base);
                return Ok(ActiveBundle {
                    asset_version: expected_hash,
                    bundle_dir: target_dir,
                    env_vars,
                    from_cache: true,
                });
            }

            // Download sealed bundle.zip to .tmp and stream-hash SHA-256
            let dl_url = if manifest.bundle_url.starts_with("http://") || manifest.bundle_url.starts_with("https://") {
                manifest.bundle_url.clone()
            } else {
                format!("{base}{}", manifest.bundle_url)
            };

            let dl_resp = client
                .get(&dl_url)
                .send()
                .await
                .map_err(|e| format!("bundle download failed: {e}"))?;

            if !dl_resp.status().is_success() {
                let status = dl_resp.status();
                let preview = truncate_utf8(&dl_resp.text().await.unwrap_or_default(), 200);
                return Err(format!("bundle download HTTP {status}: {preview}"));
            }

            let downloads_dir = bundle_root.join("_downloads");
            fs::create_dir_all(&downloads_dir).map_err(|e| format!("mkdir _downloads failed: {e}"))?;
            let tmp_zip = downloads_dir.join(format!("bundle_{}.zip.tmp", unix_ts()));

            let mut out = File::create(&tmp_zip).map_err(|e| format!("create tmp zip failed: {e}"))?;
            let mut hasher = Sha256::new();
            let mut stream = dl_resp.bytes_stream();

            while let Some(chunk_res) = stream.next().await {
                let chunk = chunk_res.map_err(|e| format!("stream chunk error: {e}"))?;
                hasher.update(&chunk);
                out.write_all(&chunk).map_err(|e| format!("write tmp zip error: {e}"))?;
            }
            out.sync_all().map_err(|e| format!("sync tmp zip error: {e}"))?;
            drop(out);

            let actual_hash = hex::encode(hasher.finalize());
            if actual_hash != expected_hash {
                return Err(format!(
                    "Bundle SHA-256 mismatch: expected {}, got {}",
                    truncate_utf8(&expected_hash, 16),
                    truncate_utf8(&actual_hash, 16)
                ));
            }

            let sealed_zip = downloads_dir.join(format!("toogin_bundle_{}.zip", &actual_hash[..12]));
            if sealed_zip.exists() {
                let backup_zip = downloads_dir.join(format!("toogin_bundle_{}.backup_{}.zip", &actual_hash[..12], unix_ts()));
                let _ = fs::rename(&sealed_zip, &backup_zip);
            }
            fs::rename(&tmp_zip, &sealed_zip).map_err(|e| format!("rename sealed zip failed: {e}"))?;

            let bundle_root_clone = bundle_root.to_path_buf();
            let hash_clone = actual_hash.clone();
            let unpacked_dir = tokio::task::spawn_blocking(move || {
                unpack_zip_atomic(&sealed_zip, &bundle_root_clone, &hash_clone)
            })
            .await
            .map_err(|e| format!("unpack task panicked: {e}"))??;

            atomic_write_zero_delete(&bundle_root.join("active.txt"), actual_hash.as_bytes())?;
            let env_vars = parse_env_bundle(&unpacked_dir, base);

            Ok(ActiveBundle {
                asset_version: actual_hash,
                bundle_dir: unpacked_dir,
                env_vars,
                from_cache: false,
            })
        }
        Ok(resp) => {
            let status = resp.status();
            let preview = truncate_utf8(&resp.text().await.unwrap_or_default(), 200);
            try_cached_fallback(bundle_root, base, format!("Manifest HTTP {status}: {preview}"))
        }
        Err(err) => try_cached_fallback(bundle_root, base, format!("Asgard unreachable: {err}")),
    }
}

fn try_cached_fallback(bundle_root: &Path, server_url: &str, reason: String) -> Result<ActiveBundle, String> {
    if let Some(active) = read_active_version(bundle_root) {
        let dir = bundle_dir_for_hash(bundle_root, &active);
        if dir.is_dir() {
            let env_vars = parse_env_bundle(&dir, server_url);
            return Ok(ActiveBundle {
                asset_version: active,
                bundle_dir: dir,
                env_vars,
                from_cache: true,
            });
        }
    }
    Err(format!("{reason} (and no verified local bundle cache exists yet)"))
}