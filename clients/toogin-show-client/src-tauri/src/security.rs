/* ========================================================================
 * STATEBLOCK HEADER
 * Project: toogin-show-client
 * File: src-tauri/src/security.rs
 * Version: 0.1.2
 * Role: Pass-2 security invariants — Windows reserved DOS name guard,
 *       percent-decoded URI path validation, Zip-Slip/symlink/zip-bomb safe
 *       extraction, Windows rename retry backoff, .env.bundle allowlist
 *       unloader, server URL validation, and UTF-8 safe truncation + tests.
 * Interactions: Used by bundle.rs, loopback.rs, and main.rs.
 * Dependencies: percent-encoding, serde_json, url, zip.
 * Layout: projects/toogin-show-client/src-tauri/src/security.rs
 * ======================================================================== */
use percent_encoding::percent_decode_str;
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::thread;
use std::time::Duration;
use url::Url;
use zip::ZipArchive;

pub const MAX_ZIP_FILES: usize = 2_000;
pub const MAX_ZIP_TOTAL_BYTES: u64 = 250 * 1024 * 1024;
pub const MAX_ZIP_FILE_BYTES: u64 = 50 * 1024 * 1024;

const ALLOWED_ENV_KEYS: &[&str] = &[
    "SHOW_CTRL_BASE_URL",
    "SHOW_CTRL_WS_URL",
    "OFFLINE_MODE",
    "CHART_OFFLINE_PREFIX",
    "CHART_FOLDER_GUITAR",
    "CHART_FOLDER_LEADS",
    "CHART_FOLDER_BASS",
    "ASSET_VERSION",
];

pub fn truncate_utf8(input: &str, max_chars: usize) -> String {
    input.chars().take(max_chars).collect()
}

pub fn is_valid_sha256_hex(s: &str) -> bool {
    s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit())
}

pub fn atomic_rename_with_retry(src: &Path, dst: &Path) -> Result<(), String> {
    let mut last_err = String::new();
    for attempt in 0..5u64 {
        match fs::rename(src, dst) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last_err = e.to_string();
                thread::sleep(Duration::from_millis(100 * (attempt + 1)));
            }
        }
    }
    Err(format!(
        "Atomic rename {} -> {} failed after retries: {last_err}",
        src.display(),
        dst.display()
    ))
}

pub fn is_windows_reserved_name(segment: &str) -> bool {
    let trimmed = segment.trim_end_matches(|c| c == '.' || c == ' ');
    let stem = trimmed.split('.').next().unwrap_or("").to_ascii_uppercase();
    matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

pub fn validate_relative_path(path: &Path) -> Result<PathBuf, String> {
    let mut clean = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::Normal(seg) => {
                let s = seg
                    .to_str()
                    .ok_or_else(|| "Non-UTF8 path segment rejected".to_string())?;
                if s.contains('\0') || s.contains('\\') {
                    return Err(format!("Unsafe character in path segment: {s}"));
                }
                if is_windows_reserved_name(s) {
                    return Err(format!("Reserved Windows DOS device name rejected: {s}"));
                }
                clean.push(seg);
            }
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(format!("Unsafe path component rejected: {}", path.display()));
            }
        }
    }
    if clean.as_os_str().is_empty() {
        return Err("Empty relative path rejected".to_string());
    }
    Ok(clean)
}

pub fn decode_and_validate_uri_path(raw_uri_path: &str) -> Result<PathBuf, String> {
    let decoded = percent_decode_str(raw_uri_path)
        .decode_utf8()
        .map_err(|_| "Invalid UTF-8 in percent-encoded URI path".to_string())?;
    let trimmed = decoded.trim_start_matches('/');
    if trimmed.contains('\\') || trimmed.contains('\0') {
        return Err("Backslash or NUL byte rejected in URI path".to_string());
    }
    validate_relative_path(Path::new(trimmed))
}

pub fn validate_server_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    let parsed = Url::parse(trimmed).map_err(|e| format!("Invalid server URL: {e}"))?;
    match parsed.scheme() {
        "http" | "https" => {}
        other => return Err(format!("Unsupported URL scheme: {other}")),
    }
    if parsed.host_str().is_none() {
        return Err("Server URL missing host".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn derive_ws_url(server_base_url: &str) -> Result<String, String> {
    let mut parsed =
        Url::parse(server_base_url).map_err(|e| format!("Invalid server URL for WS: {e}"))?;
    let ws_scheme = match parsed.scheme() {
        "https" => "wss",
        "http" => "ws",
        other => return Err(format!("Unsupported scheme for WS: {other}")),
    };
    parsed
        .set_scheme(ws_scheme)
        .map_err(|_| "Failed to set WS scheme".to_string())?;
    parsed.set_path("/ws");
    parsed.set_query(None);
    parsed.set_fragment(None);
    Ok(parsed.to_string())
}

pub fn safe_extract_zip(zip_path: &Path, dest_dir: &Path) -> Result<(), String> {
    let file = File::open(zip_path).map_err(|e| format!("Open ZIP failed: {e}"))?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid ZIP archive: {e}"))?;

    if archive.len() > MAX_ZIP_FILES {
        return Err(format!(
            "ZIP file count {} exceeds limit {}",
            archive.len(),
            MAX_ZIP_FILES
        ));
    }

    fs::create_dir_all(dest_dir).map_err(|e| format!("Create staging dir failed: {e}"))?;
    let mut total_written: u64 = 0;

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| format!("ZIP entry {i} read failed: {e}"))?;

        if let Some(mode) = entry.unix_mode() {
            if (mode & 0o170000) == 0o120000 {
                return Err(format!("Symlink entry rejected at ZIP index {i}"));
            }
        }

        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| format!("Zip-Slip entry rejected at index {i}"))?;
        let rel = validate_relative_path(&enclosed)?;
        let out_path = dest_dir.join(&rel);

        if entry.is_dir() {
            fs::create_dir_all(&out_path)
                .map_err(|e| format!("Create dir {} failed: {e}", out_path.display()))?;
            continue;
        }

        if let Some(parent) = out_path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Create parent {} failed: {e}", parent.display()))?;
        }

        let mut out_file = File::create(&out_path)
            .map_err(|e| format!("Create file {} failed: {e}", out_path.display()))?;

        let mut buf = [0u8; 32 * 1024];
        let mut file_written: u64 = 0;
        loop {
            let n = entry
                .read(&mut buf)
                .map_err(|e| format!("Read ZIP entry {i} failed: {e}"))?;
            if n == 0 {
                break;
            }
            file_written += n as u64;
            total_written += n as u64;
            if file_written > MAX_ZIP_FILE_BYTES {
                return Err(format!(
                    "ZIP entry {} exceeds single-file limit ({} bytes)",
                    rel.display(),
                    MAX_ZIP_FILE_BYTES
                ));
            }
            if total_written > MAX_ZIP_TOTAL_BYTES {
                return Err(format!(
                    "ZIP total uncompressed size exceeds limit ({} bytes)",
                    MAX_ZIP_TOTAL_BYTES
                ));
            }
            out_file
                .write_all(&buf[..n])
                .map_err(|e| format!("Write {} failed: {e}", out_path.display()))?;
        }
    }

    Ok(())
}

pub fn parse_env_bundle_allowlisted(
    raw: &str,
    server_base_url: &str,
    asset_version: &str,
) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            let key = k.trim();
            if ALLOWED_ENV_KEYS.contains(&key) {
                let val = v.trim().trim_matches('"').trim_matches('\'').to_string();
                map.insert(key.to_string(), val);
            }
        }
    }
    map.insert("SHOW_CTRL_BASE_URL".to_string(), server_base_url.to_string());
    if let Ok(ws_url) = derive_ws_url(server_base_url) {
        map.insert("SHOW_CTRL_WS_URL".to_string(), ws_url);
    }
    map.insert("OFFLINE_MODE".to_string(), "true".to_string());
    map.insert("ASSET_VERSION".to_string(), asset_version.to_string());
    map
}

pub fn render_env_local_js(env_map: &BTreeMap<String, String>) -> String {
    let json = serde_json::to_string_pretty(env_map).unwrap_or_else(|_| "{}".to_string());
    format!(
        "// Runtime env served live by toogin-show-client loopback\nwindow.__TOOGIN_ENV__ = Object.freeze({json});\n"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_windows_reserved_dos_names() {
        assert!(is_windows_reserved_name("CON"));
        assert!(is_windows_reserved_name("nul.txt"));
        assert!(is_windows_reserved_name("com1.js"));
        assert!(!is_windows_reserved_name("config.js"));
    }

    #[test]
    fn validates_percent_decoded_uri_paths() {
        assert!(decode_and_validate_uri_path("/karaoke/obs-stage-4n8v2x6k.html").is_ok());
        assert!(decode_and_validate_uri_path("/assets/my%20chart.png").is_ok());
        assert!(decode_and_validate_uri_path("/%2e%2e/secret.env").is_err());
        assert!(decode_and_validate_uri_path("/karaoke/CON.html").is_err());
    }

    #[test]
    fn validates_server_url_and_derives_ws() {
        let base = validate_server_url("http://192.168.1.50:8787/").unwrap();
        assert_eq!(base, "http://192.168.1.50:8787");
        assert_eq!(derive_ws_url(&base).unwrap(), "ws://192.168.1.50:8787/ws");
        assert_eq!(
            derive_ws_url("https://asgard.local:8787").unwrap(),
            "wss://asgard.local:8787/ws"
        );
        assert!(validate_server_url("ftp://192.168.1.50:8787").is_err());
    }

    #[test]
    fn filters_env_bundle_to_allowlist() {
        let raw = "CHART_OFFLINE_PREFIX=/assets/charts-local\nSUPABASE_SECRET_KEY=evil\n";
        let m = parse_env_bundle_allowlisted(raw, "http://127.0.0.1:8787", "abc123");
        assert_eq!(m.get("CHART_OFFLINE_PREFIX").map(String::as_str), Some("/assets/charts-local"));
        assert!(!m.contains_key("SUPABASE_SECRET_KEY"));
        assert_eq!(m.get("OFFLINE_MODE").map(String::as_str), Some("true"));
    }

    #[test]
    fn truncates_multibyte_utf8_safely() {
        let s = "🎸TooginTV✨";
        assert_eq!(truncate_utf8(s, 3), "🎸To");
    }
}
