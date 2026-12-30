#!/usr/bin/env bash
# Run only after successful regression on main. Never move existing version tags.
# 버전 규칙: 이 스크립트가 다루는 것은 **확장 버전**(downloads/extension-version.json)뿐이다.
#  · 확장 설치 파일(ZIP·Safari 유저스크립트)이 바뀌면 확장 버전을 올려야 한다(같은 태그에 다른 파일이면 실패).
#  · 사이트 코드·공략 콘텐츠(content/guide-board.json)만 바뀐 push는 확장 버전을 올리지 않으므로
#    같은 태그에 같은 설치 파일이 다시 들어온다 → 새 릴리즈를 만들지 않고 그대로 끝낸다.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
version_at() {
  git show "$1:downloads/extension-version.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])'
}
same_install_files() {
  local a=$1 b=$2 name
  for name in pokecatch-guide-extension.zip pokecatch-guide-safari.user.js; do
    [[ "$(git rev-parse "$a:downloads/$name")" == "$(git rev-parse "$b:downloads/$name")" ]] || return 1
  done
}
archive() {
  local version=$1 sha=$2 latest=$3 tag="v$1" target
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(\.[0-9]+)?$ ]]
  [[ "$(version_at "$sha")" == "$version" ]]
  git merge-base --is-ancestor "$sha" HEAD
  if git show-ref --verify --quiet "refs/tags/$tag"; then
    target=$(git rev-list -n 1 "$tag")
    if [[ "$target" != "$sha" ]]; then
      # Docs-only commits may reuse the same version, but changed binaries require a bump.
      for name in pokecatch-guide-extension.zip pokecatch-guide-safari.user.js; do
        [[ "$(git rev-parse "$target:downloads/$name")" == "$(git rev-parse "$sha:downloads/$name")" ]] || {
          echo "::error::$tag already exists with different installation files; 확장 설치 파일이 바뀌었으니 확장 버전(manifest.json·extension-version.json·Safari @version)을 올리세요."
          return 1
        }
      done
      sha=$target
    fi
  fi
  if gh release view "$tag" --json assets > "$work/assets.json" 2>/dev/null; then
    # Do not overwrite published assets; recover missing assets from the fixed tag.
    python3 - "$work/assets.json" <<'PY'
import json,sys
a=json.load(open(sys.argv[1]))["assets"]
print("Existing release assets:", ", ".join(x["name"] for x in a))
PY
    for name in pokecatch-guide-extension.zip pokecatch-guide-safari.user.js; do
      if ! python3 -c 'import json,sys; sys.exit(not any(x["name"]==sys.argv[2] for x in json.load(open(sys.argv[1]))["assets"]))' "$work/assets.json" "$name"; then
        git show "$sha:downloads/$name" > "$work/$name"
        gh release upload "$tag" "$work/$name"
      fi
    done
    return
  fi
  for name in pokecatch-guide-extension.zip pokecatch-guide-safari.user.js; do
    git show "$sha:downloads/$name" > "$work/$name"
  done
  # Consume the complete Git output before selecting the first release section.
  # With pipefail, an early awk exit otherwise sends SIGPIPE to git (141).
  git show "$sha:RELEASE_NOTES.md" > "$work/full-notes.md"
  awk 'NR==1{print;next} /^## /{exit} {print}' "$work/full-notes.md" > "$work/notes.md"
  gh release create "$tag" --target "$sha" --title "$tag" --notes-file "$work/notes.md" --latest="$latest" \
    "$work/pokecatch-guide-extension.zip" "$work/pokecatch-guide-safari.user.js"
}
# Backfill previously published packages at their original main commits.
archive 0.4.96 1eefc21e9126a2e404b32948724af3a6ed0c2db8 false
archive 0.4.97 23c6cdb60b722e450fa4c3595cace39b1911d36a false
git fetch origin main --tags
version=$(version_at HEAD)
manifest_version=$(git show HEAD:extension/manifest.json | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])')
if [[ "$manifest_version" != "$version" ]]; then
  echo "::error::extension/manifest.json ($manifest_version) and downloads/extension-version.json ($version) differ."
  exit 1
fi
# 확장 설치 파일이 그대로면(사이트·콘텐츠 변경만 있는 push) 새 확장 릴리즈를 만들지 않는다.
if git show-ref --verify --quiet "refs/tags/v$version"; then
  target=$(git rev-list -n 1 "refs/tags/v$version")
  if [[ "$target" != "$(git rev-parse HEAD)" ]] && same_install_files "$target" HEAD; then
    echo "확장 v$version: 설치 파일 변경 없음(사이트 코드·콘텐츠 변경만) — 새 확장 릴리즈를 만들지 않습니다."
  fi
fi
latest=false
if [[ "$(version_at origin/main)" == "$version" ]]; then latest=true; fi
archive "$version" "$(git rev-parse HEAD)" "$latest"
