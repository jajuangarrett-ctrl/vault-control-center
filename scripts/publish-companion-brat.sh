#!/usr/bin/env bash
# Publish a tested Companion version to its dedicated BRAT distribution repo.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
repo=jajuangarrett-ctrl/fjg-vault-center-companion
version=$(node -p 'require("./companion/manifest.json").version')
source_commit=$(git rev-parse HEAD)
if [[ -n "$(git status --porcelain)" ]]; then echo "Commit and test source before publishing."; exit 1; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
npm run build:companion -- "$work/build"
if gh release view "$version" --repo "$repo" >/dev/null 2>&1; then
  mkdir "$work/released"
  gh release download "$version" --repo "$repo" --dir "$work/released" --pattern main.js --pattern manifest.json --pattern styles.css
  for f in main.js manifest.json styles.css; do cmp "$work/build/$f" "$work/released/$f"; done
  echo "Companion $version is already published with matching artifacts."; exit 0
fi
git clone "https://github.com/$repo.git" "$work/distribution"
cp "$work/build/"{main.js,manifest.json,styles.css} "$work/distribution/"
cd "$work/distribution"
node -e 'const fs=require("fs");const m=require("./manifest.json"), v=require("./versions.json");v[m.version]=m.minAppVersion;fs.writeFileSync("versions.json",JSON.stringify(v,null,2)+"\n")'
git add main.js manifest.json styles.css versions.json
if ! git diff --cached --quiet; then git commit -m "Publish Companion $version from $source_commit"; git push origin main; fi
gh release create "$version" main.js manifest.json styles.css --repo "$repo" --target "$(git rev-parse HEAD)" --title "FJG Vault Center Companion $version" --notes "Built from Vault Control Center source commit $source_commit. See canonical source repository for changes."
