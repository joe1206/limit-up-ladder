#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""将网页端最新文件同步到 HarmonyOS 工程的 rawfile 目录。"""

from pathlib import Path
import shutil

HERE = Path(__file__).resolve().parent
WEB_ROOT = HERE.parent
RAWFILE = HERE / "entry" / "src" / "main" / "resources" / "rawfile"

RAWFILE.mkdir(parents=True, exist_ok=True)

for name in ("index.html", "data.js", "notice.json", "cloud-config.js", "favicon.ico",
             "html2canvas.min.js", "glass-overlay.js", "overlay-boot.js"):
    source = WEB_ROOT / name
    if source.exists():
        shutil.copy2(source, RAWFILE / name)

assets_source = WEB_ROOT / "assets"
assets_target = RAWFILE / "assets"
if assets_target.exists():
    shutil.rmtree(assets_target)
if assets_source.exists():
    shutil.copytree(assets_source, assets_target)

app_icon_source = WEB_ROOT / "assets" / "icon-1024.png"
if not app_icon_source.exists():
    app_icon_source = WEB_ROOT / "assets" / "icon-512.png"
if app_icon_source.exists():
    for target in (
        HERE / "AppScope" / "resources" / "base" / "media" / "app_icon.png",
        HERE / "entry" / "src" / "main" / "resources" / "base" / "media" / "icon.png",
    ):
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(app_icon_source, target)

print("harmony rawfile synced:", RAWFILE)
