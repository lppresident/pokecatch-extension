"""Check source/ZIP, extension + site versions, guide content JSON, embedded simulation modules and JS syntax.

버전 규칙 (v0.x 분리 이후)
  · 확장 버전(extension/manifest.json · downloads/extension-version.json · Safari @version · ZIP · Releases):
    확장 프로그램 코드가 바뀔 때만 올린다.
  · 사이트 버전(site-version.json · 푸터 [data-site-version] 배지): 사이트 코드(HTML/CSS/JS)가 바뀔 때만 날짜로 올린다.
  · 공략·패치노트 콘텐츠(content/guide-board.json): 콘텐츠만 추가하면 버전을 올리지 않는다.
"""
from pathlib import Path
from zipfile import ZipFile
from concurrent.futures import ThreadPoolExecutor
import json
import re
import subprocess

root = Path(__file__).resolve().parents[1]
extension = root / "extension"
download = root / "downloads"
index_html = (root / "index.html").read_text()

# --- 확장 버전: manifest == extension-version.json == Safari @version == 사이트 다운로드 섹션 표기 ---
manifest = json.loads((extension / "manifest.json").read_text())
version = manifest["version"]
assert json.loads((download / "extension-version.json").read_text())["version"] == version
safari = (download / "pokecatch-guide-safari.user.js").read_text()
assert re.search(r"^// @version\s+" + re.escape(version) + r"\s*$", safari, re.M)
assert f'version: "{version}", site:' in safari
# 사이트의 '확장 다운로드' 표기는 확장 버전을 그대로 보여 준다(사이트 버전과 별개).
assert f'class="nav-ver" aria-label="최신 버전">v{version}<' in index_html
assert f'class="version-badge" title="최신 버전">v{version}<' in index_html
assert index_html.count(f'class="dl-ver">v{version}<') == 2
assert f'최신 <strong>v{version}</strong> ·' in index_html
assert f'모바일 유저스크립트 열기</a> <span class="muted">v{version}</span>' in index_html

# --- 사이트 버전: 확장 버전과 별개. 날짜(YYYY.MM.DD)로 표기하고 index.html 푸터 배지와 같아야 한다. ---
site_version = json.loads((root / "site-version.json").read_text())["version"]
assert re.fullmatch(r"\d{4}\.\d{2}\.\d{2}", site_version), f"site-version.json: {site_version!r}"
assert re.search(r'data-site-version[^>]*>v' + re.escape(site_version) + r"<", index_html), "index.html 사이트 버전 배지가 site-version.json과 다릅니다"

# --- 공략 게시판 콘텐츠(content/guide-board.json): 사이트가 열 때 fetch로 읽어 렌더한다 ---
content = json.loads((root / "content" / "guide-board.json").read_text())
assert content.get("schemaVersion") == 1, "content/guide-board.json schemaVersion"
cards = content.get("cards")
assert isinstance(cards, list) and cards, "content/guide-board.json cards"
ids = [card.get("id") for card in cards]
assert all(isinstance(card_id, str) and card_id for card_id in ids), "card id missing"
assert len(ids) == len(set(ids)), "duplicate content card id"
by_id = {card["id"]: card for card in cards}
parents = set()
nested = 0
for card in cards:
    card_id = card["id"]
    html = card.get("html")
    assert isinstance(html, str) and html.startswith("<details "), f"card html: {card_id}"
    assert f'id="{card_id}"' in html, f"card html id mismatch: {card_id}"
    assert f'data-guide-category="{card["category"]}"' in html, f"card category mismatch: {card_id}"
    assert card["category"] in {"ranking", "underground", "tower", "training", "patch"}, f"unknown category: {card_id}"
    if "parent" in card:
        parent = by_id.get(card["parent"])
        assert parent is not None, f"unknown parent {card['parent']} for {card_id}"
        assert "<!--guide-children-->" in parent["html"], f"parent marker missing: {card['parent']}"
        assert card["category"] == "patch", f"nested card must be patch: {card_id}"
        parents.add(card["parent"])
        nested += 1
for card in cards:
    if card["id"] not in parents:
        assert "<!--guide-children-->" not in card["html"], f"unused children marker: {card['id']}"
# 게시판 카드는 JSON에만 둔다(index.html에 마크업이 남아 있으면 콘텐츠 추가 때 버전 관리가 다시 얽힌다).
assert 'data-guide-category="' not in index_html, "guide cards must live in content/guide-board.json"
assert '<script src="guide-content.js" defer></script>' in index_html

for name in ("native-guide-data", "native-guide-rankings", "native-guide"):
    assert (extension / f"{name}.js").read_text() in safari, f"Safari guide out of sync: {name}"
snapshot = json.loads((extension / "native-guide-data.js").read_text().split("const nativeGuideData = ", 1)[1].rstrip().removesuffix(";"))
assert isinstance(snapshot["updatedAt"], str) and snapshot["cards"], "missing native guide snapshot"
# Site-only publication does not require updating the packaged offline snapshot.
if snapshot["updatedAt"] == content["updatedAt"]:
    assert [card["id"] for card in snapshot["cards"]] == ids, "native guide content missing"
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
    content_js = (extension / f"{name}.js").read_text().removeprefix('"use strict";\n\n').strip()
    if name == "simulation-worker":
        content_js = content_js[content_js.index("let trials ="):]
    assert content_js in worker, f"Safari engine is out of sync: {name}"
files = [p for p in root.rglob("*.js") if ".git" not in p.parts and "versions" not in p.parts]
def check(file):
    subprocess.run(["node", "--check", str(file)], check=True, capture_output=True)
with ThreadPoolExecutor(max_workers=8) as pool:
    list(pool.map(check, files))
print(f"확장 v{version} · 사이트 v{site_version}: {len(expected)} ZIP files match, {len(cards)} content cards ({nested} nested), {len(files)} JS syntax checks passed; embedded engine matches source")
