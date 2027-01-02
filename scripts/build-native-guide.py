"""Build the packaged Safari guide using the site's owned cards; full-size artwork stays on the site, with Pillow-generated embedded previews."""
from html.parser import HTMLParser
from html import escape, unescape
from pathlib import Path
import base64, json, re
from io import BytesIO
from PIL import Image
from urllib.parse import urljoin, urlparse

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://lppresident.github.io/pokecatch-extension/"
ALLOWED = set("p h2 h3 h4 h5 h6 div section article header aside details summary ul ol li dl dt dd table thead tbody tfoot tr th td caption strong b em i small code pre blockquote br hr span time a img label button input".split())
SKIP = set("script style svg textarea iframe object embed video audio noscript".split())
VOID = {"br", "hr", "img", "input"}
ART = {}
PREVIEWS = {}
def external_asset(path):
    # Large infographic images (assets/guide-*) are linked from the published site instead of embedded
    # as base64; small icons, thumbnails and mega sprites stay packaged for offline use (v0.5.43 size diet).
    return path.startswith("assets/guide-")
def asset(path):
    if not re.fullmatch(r"assets/[\w./-]+\.(?:png|webp)", path) or ".." in Path(path).parts: return False
    file = ROOT / path
    if not file.is_file(): return False
    if external_asset(path):
        if path not in PREVIEWS:
            with Image.open(file) as image:
                image.thumbnail((720, 10000), Image.Resampling.LANCZOS)
                buf = BytesIO()
                image.save(buf, format="WEBP", quality=72, method=4)
                PREVIEWS[path] = "data:image/webp;base64," + base64.b64encode(buf.getvalue()).decode()
        return True
    if path not in ART:
        mime = "image/webp" if file.suffix == ".webp" else "image/png"
        ART[path] = "data:" + mime + ";base64," + base64.b64encode(file.read_bytes()).decode()
    return True

def safe_style(value):
    out = []
    for prop in value.split(";"):
        if ":" not in prop: continue
        k,v = map(str.strip,prop.split(":",1))
        if not re.fullmatch(r"--[a-z0-9-]+|padding|color|font-weight",k): continue
        if not re.fullmatch(r"[a-zA-Z0-9#.,%() +\-]+",v) or "url" in v.lower(): continue
        out.append(k+":"+v)
    return ";".join(out)

class SafeBody(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.skip = [], []
    def handle_starttag(self, tag, attrs):
        if self.skip:
            if tag in SKIP and tag != "embed": self.skip.append(tag)
            return
        if tag in SKIP:
            if tag != "embed": self.skip.append(tag)
            return
        if tag not in ALLOWED: return
        safe = []
        for key,val in attrs:
            if key in {"hidden","open"}: safe.append(key); continue
            val = val or ""
            if key == "href" and tag == "a":
                url = urljoin(SITE, val)
                if urlparse(url).scheme == "https": safe.append(f'href="{escape(url, quote=True)}" target="_blank" rel="noopener noreferrer"')
                continue
            if key == "src" and tag == "img":
                if asset(val):
                    if external_asset(val): safe.append(f'data-native-guide-full="{escape(SITE + val, quote=True)}"')
                    safe.append(f'data-native-guide-img="{escape(val, quote=True)}"')
                continue
            if key == "style":
                val = safe_style(val)
                if not val: continue
            elif key == "type" and tag in {"button","input"}:
                val = "button" if tag == "button" else "search"
            elif key in {"class","title","alt","width","height","loading","decoding","role","scope","datetime","tabindex","placeholder","autocomplete","rowspan","colspan"}: pass
            elif re.fullmatch(r"aria-[a-z-]+|data-(?:t5|ts)-[a-z-]+|data-(?:q|rank|best|guide-pokemon)",key):
                if key == "data-guide-pokemon": asset("assets/mega-sprites/"+val+"-mega.png")
            else: continue
            safe.append(f'{key}="{escape(val, quote=True)}"')
        if tag == "img" and any(x.startswith('data-native-guide-full="') for x in safe):
            if not any(x.startswith("loading=") for x in safe): safe.append('loading="lazy"')
            if not any(x.startswith("decoding=") for x in safe): safe.append('decoding="async"')
        if tag == "button" and not any(x.startswith("type=") for x in safe): safe.append('type="button"')
        self.parts.append("<" + tag + (" " + " ".join(safe) if safe else "") + ">")
    def handle_endtag(self, tag):
        if self.skip:
            if tag == self.skip[-1]: self.skip.pop()
            return
        if tag in ALLOWED and tag not in VOID: self.parts.append("</" + tag + ">")
    def handle_data(self, data):
        if not self.skip: self.parts.append(escape(data))
    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID: self.handle_endtag(tag)

def sanitize(value):
    safe = SafeBody(); safe.feed(value); return "".join(safe.parts)
def plain(value):
    return " ".join(unescape(re.sub(r"<[^>]+>", " ", value)).split())

data = json.loads((ROOT / "content/guide-board.json").read_text())
cards = []
for card in data["cards"]:
    raw = card["html"]
    header, body = raw.split("</summary>", 1)
    title = re.search(r"<strong[^>]*>([\s\S]*?)</strong>", header)
    sub = re.search(r'<span class="gb-sub">([\s\S]*?)</span>', header)
    summary = header.split("<summary>", 1)[1]
    cls = re.search(r'<details class="([^"]+)"', header).group(1)
    cards.append({"id": card["id"], "category":card["category"], "parent":card.get("parent"),
                  "title":plain(title.group(1)) if title else card["id"], "summary":plain(sub.group(1)) if sub else "",
                  "classes":cls, "header":sanitize(summary), "body":sanitize(re.sub(r"</details>\s*$", "", body))})
css = "\n".join((ROOT / name).read_text() for name in ("guide-board.css", "type-top5.css", "type-stat-top5.css"))
snapshot = {"updatedAt":data["updatedAt"], "cards":cards, "css":css,
            "art":ART, "fallbackArt":PREVIEWS, "statData":json.loads((ROOT / "type-stat-top5-data.json").read_text())}
out=ROOT / "extension/native-guide-data.js"
out.write_text('"use strict";\n\n// Generated by scripts/build-native-guide.py; do not edit.\nconst nativeGuideData = '+json.dumps(snapshot,ensure_ascii=False,separators=(",",":"))+';\n')
# The same renderer runs inside a card-local DOM with an offline-only data adapter.
wrappers = ['"use strict";\n\n// Generated from the website ranking renderers; do not edit.\n']
for filename, name in [("type-top5.js","nativeGuideMountAttackRanking"),("type-stat-top5.js","nativeGuideMountStatRanking")]:
    source=(ROOT / filename).read_text()
    wrappers.append("function "+name+"(root, stats, icons) {\n  const document = {querySelector: selector => root.matches(selector) ? root : root.querySelector(selector)};\n  const fetch = async () => ({ok:true, json:async () => stats});\n  const globalThis = {pokemonIcons:icons, fetch};\n"+source+"\n}\n")
(ROOT / "extension/native-guide-rankings.js").write_text("\n".join(wrappers))
print(len(cards),"cards",len(ART),"images",out.stat().st_size,"bytes")
