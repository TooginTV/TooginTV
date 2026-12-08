#!/usr/bin/env python3
"""
================================================================================
STATEBLOCK HEADER
Project: toogin-show-client
File: scripts/generate_icons.py
Version: 0.1.2
Role: Zero-dependency Python stdlib generator for Tauri v2 Windows/Linux app
  icons (src-tauri/icons/32x32.png, 128x128.png, and multi-entry icon.ico)
  rendered in TooginTV void black (#000000), cyan (#4ce0e4), and pink (#eb74ab).
Interactions: Invoked automatically by scripts/build_show_client.ps1 before
  cargo build / cargo tauri build if src-tauri/icons/icon.ico is missing.
Dependencies: Python 3.9+ stdlib only (pathlib, struct, zlib).
Layout: projects/toogin-show-client/scripts/generate_icons.py
================================================================================
"""
from __future__ import annotations

import pathlib
import struct
import zlib

VOID_BLACK = (0x00, 0x00, 0x00, 0xFF)
TOOGIN_CYAN = (0x4C, 0xE0, 0xE4, 0xFF)
TOOGIN_PINK = (0xEB, 0x74, 0xAB, 0xFF)
CRT_AMBER = (0xFF, 0xB0, 0x00, 0xFF)


def _png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)


def render_toogin_png(size: int) -> bytes:
    """Render a crisp geometric TooginTV Stage HUD icon as an RGBA PNG."""
    border = max(2, size // 12)
    inner_margin = max(4, size // 4)
    bar_h = max(2, size // 10)
    mid = size // 2

    rows = bytearray()
    for y in range(size):
        rows.append(0)  # PNG filter type 0 (None)
        for x in range(size):
            on_outer = x < border or x >= size - border or y < border or y >= size - border
            in_inner = inner_margin <= x < size - inner_margin and inner_margin <= y < size - inner_margin
            in_t_top = in_inner and (y < inner_margin + bar_h)
            in_t_stem = in_inner and (abs(x - mid) < max(1, bar_h // 2 + 1))

            if on_outer:
                px = TOOGIN_CYAN
            elif in_t_top or in_t_stem:
                px = TOOGIN_PINK
            elif (abs(x - mid) == size // 3 and abs(y - mid) < size // 5):
                px = CRT_AMBER
            else:
                px = VOID_BLACK
            rows.extend(px)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(rows), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", idat)
        + _png_chunk(b"IEND", b"")
    )


def build_ico(png_entries: list[tuple[int, bytes]]) -> bytes:
    """Pack PNG payloads into a standard Windows Vista+ multi-resolution ICO."""
    count = len(png_entries)
    header = struct.pack("<HHH", 0, 1, count)
    offset = 6 + (16 * count)
    dir_entries = bytearray()
    payload = bytearray()

    for size, png_bytes in png_entries:
        dim = 0 if size >= 256 else size
        dir_entries.extend(
            struct.pack(
                "<BBBBHHII",
                dim,
                dim,
                0,
                0,
                1,
                32,
                len(png_bytes),
                offset,
            )
        )
        payload.extend(png_bytes)
        offset += len(png_bytes)

    return header + bytes(dir_entries) + bytes(payload)


def main() -> None:
    root = pathlib.Path(__file__).resolve().parent.parent
    icons_dir = root / "src-tauri" / "icons"
    icons_dir.mkdir(parents=True, exist_ok=True)

    png_32 = render_toogin_png(32)
    png_128 = render_toogin_png(128)
    ico_bytes = build_ico([(32, png_32), (128, png_128)])

    (icons_dir / "32x32.png").write_bytes(png_32)
    (icons_dir / "128x128.png").write_bytes(png_128)
    (icons_dir / "icon.ico").write_bytes(ico_bytes)
    print(f"Generated icons in {icons_dir} (32x32.png, 128x128.png, icon.ico)")


if __name__ == "__main__":
    main()
