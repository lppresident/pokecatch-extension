"""Check source/ZIP, version consistency, embedded simulation modules and JS syntax."""
from pathlib import Path
from zipfile import ZipFile
from concurrent.futures import ThreadPoolExecutor
import json
import re
import subprocess

root = Path(__file__).resolve().parents[1]
extension = root / "extension"
download = root / "downloads"
manifest = json.loads((extension / "manifest.json").read_text())
version = manifest["version"]
assert json.loads((download / "extension-version.json").read_text())["version"] == version
safari = (download / "pokecatch-guide-safari.user.js").read_text()
assert re.search(r"^// @version\s+" + re.escape(version) + r"\s*$", safari, re.M)
assert f'version: "{version}", site:' in safari
assert f'class="version-badge" title="최신 버전">v{version}<' in (root / "index.html").read_text()
prefix = "pokecatch-guide-extension/"
expected = {prefix + p.relative_to(extension).as_posix(): p for p in extension.rglob("*") if p.is_file()}
with ZipFile(download / "pokecatch-guide-extension.zip") as archive:
    assert archive.testzip() is None
    names = [n for n in archive.namelist() if not n.endswith("/")]
    assert len(names) == len(set(names))
    assert set(names) == set(expected), "ZIP source membership differs"
    for name, file in expected.items():
        assert archive.read(name) == file.read_bytes(), f"ZIP differs: {file}"
worker = safari[safari.index("function safariSimulation("):safari.index("\nfunction initialize(", safari.index("function safariSimulation("))]
for name in ("daily-event-simulation", "elite-battle", "farm-analysis", "farm-simulation", "growth-guide", "simulation-worker", "expedition-daily-plan", "expedition-data", "expedition-loot", "tower-simulation", "shiny-trade-plan"):
    content = (extension / f"{name}.js").read_text().removeprefix('"use strict";\n\n').strip()
    if name == "simulation-worker":
        content = content[content.index("let trials ="):]
    assert content in worker, f"Safari engine is out of sync: {name}"
files = [p for p in root.rglob("*.js") if ".git" not in p.parts and "versions" not in p.parts]
def check(file):
    subprocess.run(["node", "--check", str(file)], check=True, capture_output=True)
with ThreadPoolExecutor(max_workers=8) as pool:
    list(pool.map(check, files))
print(f"v{version}: {len(expected)} ZIP files match, {len(files)} JS syntax checks passed; embedded engine matches source")
