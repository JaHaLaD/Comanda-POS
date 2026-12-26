#!/usr/bin/env bash
# Arma dist-local/comanda-android.apk sin firmar: la firma el PC de cada local al entregarla (servidor/apk.ts).
# Necesita Java 17 o más, y el SDK de Android en ANDROID_HOME, o bien AAPT2, D8 (r8.jar) y ANDROID_JAR.
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${ANDROID_JAR:-}" ]; then
  ANDROID_JAR=$(ls -d "$ANDROID_HOME"/platforms/android-3[4-9]/android.jar | sort -V | tail -1)
  T=$(ls -d "$ANDROID_HOME"/build-tools/3[4-9].* | sort -V | tail -1)
  AAPT2=$T/aapt2; D8=$T/lib/d8.jar
fi
O=../dist-local/android; rm -rf "$O"; mkdir -p "$O"/{gen,clases,res}
cp -r res/. "$O/res/"
node sonidos.mjs "$O/res/raw"
"$AAPT2" compile --dir "$O/res" -o "$O/res.zip"
"$AAPT2" link -I "$ANDROID_JAR" --manifest AndroidManifest.xml -A assets --java "$O/gen" --auto-add-overlay \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "${VERSION_APP:-1}" --version-name "$(node -p "require('../package.json').version").${VERSION_APP:-1}" \
  -o "$O/base.apk" "$O/res.zip"
find java "$O/gen" -name '*.java' > "$O/fuentes"
javac -nowarn -Xlint:-options --release 17 -encoding UTF-8 -classpath "$ANDROID_JAR" -d "$O/clases" @"$O/fuentes"
java -cp "$D8" com.android.tools.r8.D8 --release --min-api 26 --lib "$ANDROID_JAR" --output "$O" $(find "$O/clases" -name '*.class')
(cd "$O" && zip -q base.apk classes.dex)
mv "$O/base.apk" ../dist-local/comanda-android.apk
rm -rf "$O"
ls -l ../dist-local/comanda-android.apk
