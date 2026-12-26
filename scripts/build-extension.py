"""Build the published Chrome ZIP from the extension directory."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
source = ROOT / "extension"
target = ROOT / "downloads" / "pokecatch-guide-extension.zip"
prefix = "pokecatch-guide-extension/"
with ZipFile(target, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
    directory = ZipInfo(prefix)
    directory.external_attr = (0o40755 << 16) | 0x10
    archive.writestr(directory, b"")
    for file in sorted(source.rglob("*")):
        if not file.is_file():
            continue
        info = ZipInfo(prefix + file.relative_to(source).as_posix())
        info.external_attr = 0o100644 << 16
        info.compress_type = ZIP_DEFLATED
        archive.writestr(info, file.read_bytes(), compresslevel=9)
print(f"Built {target.name}")
