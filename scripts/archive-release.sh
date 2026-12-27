#!/usr/bin/env bash
# Run only after successful regression on main. Never move existing version tags.
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
version_at() {
  git show "$1:downloads/extension-version.json" | python3 -c 'import json,sys; print(json.load(sys.stdin)["version"])'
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
          echo "::error::$tag already exists with different installation files; bump the version."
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
latest=false
if [[ "$(version_at origin/main)" == "$version" ]]; then latest=true; fi
archive "$version" "$(git rev-parse HEAD)" "$latest"
