#!/bin/bash
# Publishes a game update. Every installed Android app downloads it in the background (only the files that
# changed) and shows "Fresh delivery: Open it"; it is also live at once for anyone playing in a browser.
#   1. bump "version" (and write "notes") in version.json
#   2. ./tools/publish-update.sh
# Changes to the Java side (android/) need a new APK instead: bump "minNative" in version.json and NATIVE in
# MainActivity.java, rebuild with android/build-apk.sh, and replace download/BlindSpot.apk.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="${REPO:-paimaxx/blindspot}"
V=$(node -p "require('./version.json').version")
LIVE=$(node -p "try { require('./update/latest.json').version } catch { 0 }")
[ "$V" -gt "$LIVE" ] || { echo "version.json says v$V but v$LIVE is already published: bump the version first"; exit 1; }
sed -i "s/^const VERSION = 'blindspot-v[0-9.]*';/const VERSION = 'blindspot-v$V';/" sw.js    # browsers refresh their offline copy
git add -A && git commit -qm "Game v$V" && git push -q origin HEAD:main
SHA=$(git rev-parse HEAD)
mkdir -p update && node tools/release.mjs "https://raw.githubusercontent.com/$REPO/$SHA/" > update/latest.json
git add update/latest.json && git commit -qm "Publish game update v$V" && git push -q origin HEAD:main
echo "Published v$V. Phones pick it up within a few minutes of their next start."
