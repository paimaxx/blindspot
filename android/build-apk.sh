#!/bin/bash
# Builds BlindSpot.apk from this game folder with the Android build tools only (no Gradle, no Android Studio).
#   Needs: Java 17+, an Android SDK with build-tools (36 tested) and platforms/android-35.
#   ANDROID_SDK=/path/to/sdk ./android/build-apk.sh        -> download/BlindSpot.apk
#   (or point BUILD_TOOLS and ANDROID_JAR at the build-tools folder and android.jar directly)
set -euo pipefail
A="$(cd "$(dirname "$0")" && pwd)"; GAME="$(dirname "$A")"
SDK="${ANDROID_SDK:-${ANDROID_HOME:-$HOME/Android/Sdk}}"
BT="${BUILD_TOOLS:-$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1)}"
JAR="${ANDROID_JAR:-$SDK/platforms/android-35/android.jar}"
[ -x "$BT/aapt2" ] && [ -f "$JAR" ] || { echo "Android build tools or android.jar not found (BT=$BT JAR=$JAR)"; exit 1; }
OUT="$A/build"; WWW="$OUT/assets/www"; mkdir -p "$GAME/download"
rm -rf "$OUT"; mkdir -p "$WWW" "$OUT/gen" "$OUT/classes" "$OUT/dex"

# 1. the game, minus dev-only files (fonts are self-hosted in fonts/, so it works with no connection)
cd "$GAME"; cp -r index.html manifest.webmanifest version.json js assets vendor fonts "$WWW/"

# 2. resources + manifest + assets -> base apk
"$BT/aapt2" compile --dir "$A/res" -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest "$A/AndroidManifest.xml" -A "$OUT/assets" \
  --java "$OUT/gen" -0 glb -0 woff2 -0 png -0 jpg "$OUT/res.zip"

# 3. code -> dex
javac -nowarn -source 11 -target 11 -cp "$JAR" -d "$OUT/classes" $(find "$A/src" "$OUT/gen" -name '*.java') 2>&1 \
  | grep -v "bootstrap classpath\|^1 warning\|^warning: \[options\]\|^Picked up" || true
"$BT/d8" --lib "$JAR" --min-api 24 --release --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
cp "$OUT/base.apk" "$OUT/unsigned.apk"; (cd "$OUT/dex" && zip -q -j "$OUT/unsigned.apk" classes.dex)

# 4. align + sign. Keep blindspot-release.keystore: every update must be signed with the same key to install over the old one.
KS="$A/blindspot-release.keystore"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -alias blindspot -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Blind Spot" -storepass blindspot -keypass blindspot
"$BT/zipalign" -p -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:blindspot --key-pass pass:blindspot --v4-signing-enabled false --out "$GAME/download/BlindSpot.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$GAME/download/BlindSpot.apk" && rm -rf "$OUT" && ls -la "$GAME/download/BlindSpot.apk"
