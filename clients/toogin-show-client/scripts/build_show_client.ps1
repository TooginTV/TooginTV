<#
================================================================================
STATEBLOCK HEADER
Project: toogin-show-client
File: scripts/build_show_client.ps1
Version: 0.1.2
Role: Zero-Delete compile test & release builder for toogin-show-client on
  Asgard. Auto-generates Windows icons if missing, runs `cargo test` and
  `cargo build --release` (or `cargo tauri build`), and writes
  G:\My Drive\Master_Control\Outbox\toogin_show_client_build_latest.md.
Interactions: Compiles C:\Users\rem\master_control_core\projects\toogin-show-client\src-tauri.
Dependencies: PowerShell 5.1+, Python 3.9+, Cargo/Rust 1.78+, optional cargo-tauri v2.
Layout: projects/toogin-show-client/scripts/build_show_client.ps1
================================================================================
#>
param(
    [switch]$PackageInstaller
)
$ErrorActionPreference = "Stop"

$ProjDir  = "C:\Users\rem\master_control_core\projects\toogin-show-client"
$TauriDir = Join-Path $ProjDir "src-tauri"
$IconPath = Join-Path $TauriDir "icons\icon.ico"
$IconGen  = Join-Path $ProjDir "scripts\generate_icons.py"
$OutboxMd = "G:\My Drive\Master_Control\Outbox\toogin_show_client_build_latest.md"
$t0 = Get-Date

if (-not (Test-Path $IconPath)) {
    & python $IconGen
    if ($LASTEXITCODE -ne 0) {
        throw "generate_icons.py failed (exit $LASTEXITCODE)"
    }
}

Push-Location $TauriDir
try {
    $testOut  = & cargo test -- --nocapture 2>&1
    $testExit = $LASTEXITCODE
    if ($testExit -ne 0) {
        $buildOut  = "Skipped release build because cargo test failed."
        $buildExit = $testExit
    } elseif ($PackageInstaller) {
        $buildOut  = & cargo tauri build 2>&1
        $buildExit = $LASTEXITCODE
    } else {
        $buildOut  = & cargo build --release --message-format=short 2>&1
        $buildExit = $LASTEXITCODE
    }
} finally {
    Pop-Location
}

$durSec = [Math]::Round(((Get-Date) - $t0).TotalSeconds, 2)
$exePath = Join-Path $TauriDir "target\release\toogin-show-client.exe"
$exeInfo = if (Test-Path $exePath) { "$((Get-Item $exePath).Length) bytes" } else { "MISSING" }
$tsUtc = (Get-Date).ToUniversalTime().ToString("o")
$bt = [char]96
$fence = "$bt$bt$bt"

$lines = @(
    "# toogin-show-client Build & Test Report",
    "",
    "- **Timestamp (UTC):** $bt$tsUtc$bt",
    "- **cargo test Exit:** $bt$testExit$bt",
    "- **Build Exit:** $bt$buildExit$bt",
    "- **Duration:** $bt${durSec}s$bt",
    "- **Binary:** $bt$exePath$bt ($exeInfo)",
    "",
    "## cargo test Output",
    "${fence}text",
    (($testOut | Out-String).Trim()),
    $fence,
    "",
    "## Build Output",
    "${fence}text",
    (($buildOut | Out-String).Trim()),
    $fence
)

[System.IO.File]::WriteAllText($OutboxMd, ($lines -join "`n") + "`n", [System.Text.UTF8Encoding]::new($false))

if ($buildExit -ne 0) {
    throw "toogin-show-client build failed (exit $buildExit)"
}
Write-Output "Build OK (${durSec}s): $exePath ($exeInfo)"
