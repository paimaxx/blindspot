#!/bin/bash
# Builds the Android app from this game folder with the Android build tools only (no Gradle, no Android Studio).
#   Needs: Java 17+, an Android SDK with build-tools (36 tested) and platforms/android-36.
#   ANDROID_SDK=/path/to/sdk ./android/build-apk.sh        -> download/BlindSpot.apk   (sideload, app.blindspot.game)
#   ANDROID_SDK=/path/to/sdk ./android/build-apk.sh play   -> android/out/BlindSpot-play.aab (Play Store, com.paimaxx.blindspot)
#   (or point BUILD_TOOLS and ANDROID_JAR at the build-tools folder and android.jar directly)
#   The Play build also needs bundletool: BUNDLETOOL="java -jar bundletool-all.jar" (github.com/google/bundletool/releases)
set -euo pipefail
A="$(cd "$(dirname "$0")" && pwd)"; GAME="$(dirname "$A")"
SDK="${ANDROID_SDK:-${ANDROID_HOME:-$HOME/Android/Sdk}}"
BT="${BUILD_TOOLS:-$(ls -d "$SDK"/build-tools/* 2>/dev/null | sort -V | tail -1)}"
JAR="${ANDROID_JAR:-$SDK/platforms/android-36/android.jar}"
FLAVOR="${1:-sideload}"; PLAY_ID=com.paimaxx.blindspot
[ -x "$BT/aapt2" ] && [ -f "$JAR" ] || { echo "Android build tools or android.jar not found (BT=$BT JAR=$JAR)"; exit 1; }
OUT="$A/build"; WWW="$OUT/assets/www"; mkdir -p "$GAME/download"
rm -rf "$OUT"; mkdir -p "$WWW" "$OUT/gen" "$OUT/classes" "$OUT/dex"

# 1. the game, minus dev-only files (fonts are self-hosted in fonts/, so it works with no connection)
cd "$GAME"; cp -r index.html manifest.webmanifest version.json js assets vendor fonts "$WWW/"

# 1p. the Play build sells the Full Basket: Google Play Billing Library + what it needs, from Google's Maven (cached)
MANIFEST="$A/AndroidManifest.xml"; SRC=("$A/src"); JARS=(); LIBRES=(); LIBPKG=()
if [ "$FLAVOR" = play ]; then
  DEPS="$A/build-deps"; mkdir -p "$DEPS"
  python3 "$A/fetch-deps.py" "$DEPS" "com.android.billingclient:billing:${BILLING_VERSION:-8.3.0}"
  LIBMF=()
  while IFS=$'\t' read -r kind path pkg; do
    [ -n "$kind" ] || continue
    if [ "$kind" = jar ]; then JARS+=("$path"); continue; fi
    [ -f "$path/classes.jar" ] && JARS+=("$path/classes.jar")
    for j in "$path"/libs/*.jar; do [ -f "$j" ] && JARS+=("$j"); done
    [ -f "$path/AndroidManifest.xml" ] && LIBMF+=("$path/AndroidManifest.xml")
    if [ -d "$path/res" ] && [ -n "$(ls -A "$path/res")" ]; then
      "$BT/aapt2" compile --dir "$path/res" -o "$OUT/lib${#LIBRES[@]}.zip"; LIBRES+=("$OUT/lib${#LIBRES[@]}.zip"); LIBPKG+=("$pkg")
    fi
  done < "$DEPS/deps.txt"
  python3 "$A/merge-manifest.py" "$A/AndroidManifest.xml" "$OUT/AndroidManifest.xml" "$PLAY_ID" ${LIBMF[@]+"${LIBMF[@]}"}
  MANIFEST="$OUT/AndroidManifest.xml"; SRC+=("$A/src-play")
fi
CP="$JAR"; for j in ${JARS[@]+"${JARS[@]}"}; do CP="$CP:$j"; done

# 2. resources + manifest + assets -> base apk (the Play bundle wants them in protobuf form, under its own package name)
"$BT/aapt2" compile --dir "$A/res" -o "$OUT/res.zip"
if [ "$FLAVOR" = play ]; then LINK=(--proto-format --rename-manifest-package "$PLAY_ID"); else LINK=(); fi
[ ${#LIBPKG[@]} -gt 0 ] && LINK+=(--extra-packages "$(IFS=:; echo "${LIBPKG[*]}")")
"$BT/aapt2" link -o "$OUT/base.apk" -I "$JAR" --manifest "$MANIFEST" -A "$OUT/assets" \
  --java "$OUT/gen" -0 glb -0 woff2 -0 png -0 jpg ${LINK[@]+"${LINK[@]}"} ${LIBRES[@]+"${LIBRES[@]}"} "$OUT/res.zip"

# 3. code -> dex (the Play build adds src-play/ and the billing library's classes)
javac -nowarn -source 11 -target 11 -cp "$CP" -d "$OUT/classes" $(find "${SRC[@]}" "$OUT/gen" -name '*.java') 2>&1 \
  | grep -v "bootstrap classpath\|^1 warning\|^warning: \[options\]\|^Picked up\|^Note: " || true
[ -f "$OUT/classes/app/blindspot/game/MainActivity.class" ] || { echo "javac failed"; exit 1; }
if [ "$FLAVOR" = play ] && [ ! -f "$OUT/classes/app/blindspot/game/PlayStore.class" ]; then echo "javac failed (PlayStore)"; exit 1; fi
"$BT/d8" --lib "$JAR" --min-api 24 --release --output "$OUT/dex" $(find "$OUT/classes" -name '*.class') ${JARS[@]+"${JARS[@]}"}

if [ "$FLAVOR" = play ]; then
  # 4p. module layout -> app bundle -> signed with the upload key (Google re-signs it with the app signing key it keeps)
  BUNDLETOOL="${BUNDLETOOL:-java -jar $A/bundletool-all.jar}"
  M="$OUT/module"; mkdir -p "$M/manifest" "$M/dex"; (cd "$M" && unzip -q "$OUT/base.apk")
  mv "$M/AndroidManifest.xml" "$M/manifest/"; cp "$OUT"/dex/classes*.dex "$M/dex/"
  (cd "$M" && zip -q -r -D "$OUT/base.zip" .)
  echo '{"compression":{"uncompressedGlob":["assets/**/*.glb","assets/**/*.woff2","assets/**/*.png","assets/**/*.jpg"]}}' > "$OUT/config.json"
  mkdir -p "$A/out"; rm -f "$A/out/BlindSpot-play.aab"
  $BUNDLETOOL build-bundle --modules="$OUT/base.zip" --config="$OUT/config.json" --output="$OUT/unsigned.aab"
  UK="$A/blindspot-upload.keystore"; UP="$A/upload-key.properties"
  if [ ! -f "$UK" ]; then   # first Play build: make the upload key. Keep both files private and safe (they're gitignored).
    PW=$(openssl rand -base64 18 | tr -d '/+=')
    keytool -genkeypair -keystore "$UK" -alias upload -keyalg RSA -keysize 4096 -validity 10000 \
      -dname "CN=Paimaxx Productions, O=Blind Spot" -storepass "$PW" -keypass "$PW" 2>&1 | grep -v "^Picked up" || true
    printf 'storeFile=blindspot-upload.keystore\nkeyAlias=upload\npassword=%s\n' "$PW" > "$UP"; chmod 600 "$UP"
  fi
  PW=$(sed -n 's/^password=//p' "$UP")
  jarsigner -sigalg SHA256withRSA -digestalg SHA-256 -keystore "$UK" -storepass "$PW" -keypass "$PW" \
    -signedjar "$A/out/BlindSpot-play.aab" "$OUT/unsigned.aab" upload 2>&1 | grep -v "^Picked up" || true
  jarsigner -verify "$A/out/BlindSpot-play.aab" 2>&1 | grep -v "^Picked up" | head -1
  rm -rf "$OUT"; ls -la "$A/out/BlindSpot-play.aab"; exit 0
fi
cp "$OUT/base.apk" "$OUT/unsigned.apk"; (cd "$OUT/dex" && zip -q -j "$OUT/unsigned.apk" classes*.dex)

# 4. align + sign. Keep blindspot-release.keystore: every update must be signed with the same key to install over the old one.
KS="$A/blindspot-release.keystore"
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -alias blindspot -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Blind Spot" -storepass blindspot -keypass blindspot
"$BT/zipalign" -p -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:blindspot --key-pass pass:blindspot --v4-signing-enabled false --out "$GAME/download/BlindSpot.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify "$GAME/download/BlindSpot.apk" && rm -rf "$OUT" && ls -la "$GAME/download/BlindSpot.apk"
