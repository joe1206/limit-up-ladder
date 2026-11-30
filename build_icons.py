#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用纯标准库生成涨停天梯应用图标：PNG / ICO / ICNS。

图标源设计见 assets/icon.svg；此脚本用于生成可在网页、Windows EXE、macOS .app 中直接使用的位图版本。
"""

import math
import os
import struct
import zlib

BASE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(BASE, "assets")
SS = 4  # 超采样倍数


def lerp(a, b, t):
    return a + (b - a) * t


def inside_round_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def dist_to_segment(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    if dx == 0 and dy == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def blend(dst, src, alpha):
    return tuple(lerp(dst[i], src[i], alpha) for i in range(3))


def sample(x, y):
    if not inside_round_rect(x, y, 0, 0, 1, 1, 0.22):
        return (0, 0, 0, 0)

    t = min(1.0, max(0.0, (x + y) / 2))
    color = (
        lerp(0.84, 0.50, t),
        lerp(0.29, 0.11, t),
        lerp(0.21, 0.11, t),
        1.0,
    )

    bars = [
        (0.18, 0.65, 0.30, 0.88, (1.00, 0.98, 0.93), 0.72),
        (0.35, 0.55, 0.47, 0.88, (1.00, 0.97, 0.90), 0.84),
        (0.52, 0.44, 0.64, 0.88, (0.98, 0.94, 0.84), 0.94),
        (0.69, 0.30, 0.81, 0.88, (0.98, 0.82, 0.37), 1.0),
    ]
    for x0, y0, x1, y1, bar_color, alpha in bars:
        if inside_round_rect(x, y, x0, y0, x1, y1, 0.025):
            color = (*blend(color[:3], bar_color, alpha), 1.0)
            break

    arrow_segments = [
        (0.19, 0.61, 0.79, 0.25),
        (0.67, 0.25, 0.79, 0.25),
        (0.79, 0.25, 0.79, 0.37),
    ]
    if any(dist_to_segment(x, y, *seg) <= 0.014 for seg in arrow_segments):
        color = (1.0, 0.96, 0.89, 1.0)

    if math.hypot(x - 0.24, y - 0.25) <= 0.031:
        color = (1.0, 0.91, 0.66, 0.95)
    if math.hypot(x - 0.31, y - 0.20) <= 0.016:
        color = (1.0, 0.96, 0.89, 0.75)

    return color


def png_chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)


def make_png(size):
    raw = bytearray()
    for py in range(size):
        raw.append(0)
        for px in range(size):
            acc = [0.0, 0.0, 0.0, 0.0]
            for sy in range(SS):
                for sx in range(SS):
                    x = (px + (sx + 0.5) / SS) / size
                    y = (py + (sy + 0.5) / SS) / size
                    c = sample(x, y)
                    for i in range(4):
                        acc[i] += c[i]
            n = SS * SS
            raw.extend(int(round(acc[i] / n * 255)) for i in range(4))

    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + png_chunk(b"IHDR", header) + png_chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + png_chunk(b"IEND", b"")


def make_ico(pngs):
    sizes = [16, 32, 48, 64, 256]
    out = bytearray(struct.pack("<HHH", 0, 1, len(sizes)))
    offset = 6 + 16 * len(sizes)
    for size in sizes:
        data = pngs[size]
        out.extend(struct.pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(data), offset))
        offset += len(data)
    for size in sizes:
        out.extend(pngs[size])
    return bytes(out)


def make_icns(pngs):
    entries = []
    codes = {16: b"icp4", 32: b"icp5", 64: b"icp6", 128: b"ic07", 256: b"ic08", 512: b"ic09"}
    for size, code in codes.items():
        data = pngs[size]
        entries.append(code + struct.pack(">I", len(data) + 8) + data)
    total = 8 + sum(len(entry) for entry in entries)
    return b"icns" + struct.pack(">I", total) + b"".join(entries)


def main():
    os.makedirs(ASSETS, exist_ok=True)
    sizes = [16, 32, 48, 64, 128, 256, 512, 1024]
    pngs = {}
    for size in sizes:
        data = make_png(size)
        pngs[size] = data
        with open(os.path.join(ASSETS, "icon-%d.png" % size), "wb") as fh:
            fh.write(data)
    with open(os.path.join(BASE, "favicon.ico"), "wb") as fh:
        fh.write(make_ico(pngs))
    with open(os.path.join(ASSETS, "icon.icns"), "wb") as fh:
        fh.write(make_icns(pngs))
    print("generated:", ", ".join("icon-%d.png" % s for s in sizes), "favicon.ico", "assets/icon.icns")


if __name__ == "__main__":
    main()
