#!/usr/bin/env python3
"""Give app.js and styles.css content-hashed names so browsers never run stale code.

Run after editing assets/app.src.js or assets/styles.src.css:
    python3 tools/version_assets.py
It writes assets/app.<hash>.js and assets/styles.<hash>.css, deletes older
hashed copies, and points index.html at the new names.
"""
import hashlib, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
assets = root / "assets"
index = root / "index.html"
html = index.read_text()
for src, stem, ext in [("app.src.js", "app", "js"), ("styles.src.css", "styles", "css")]:
    data = (assets / src).read_bytes()
    h = hashlib.sha256(data).hexdigest()[:10]
    name = f"{stem}.{h}.{ext}"
    for old in assets.glob(f"{stem}.*.{ext}"):
        if old.name not in (name, src):
            old.unlink()
    (assets / name).write_bytes(data)
    html, n = re.subn(rf'assets/{stem}(\.[0-9a-f]{{10}})?\.{ext}', f"assets/{name}", html)
    assert n == 1, f"expected one reference to {stem}.{ext} in index.html, found {n}"
    print(name)
index.write_text(html)
