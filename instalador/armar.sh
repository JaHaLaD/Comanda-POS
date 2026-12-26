#!/usr/bin/env bash
# Arma ComandaInstalador.exe. Requiere makensis y haber corrido `npm run build:local` y `android/armar.sh`.
set -euo pipefail
cd "$(dirname "$0")"
NODE=v24.24.0
S=../dist-instalador; T=$S/archivos
rm -rf "$S"; mkdir -p "$T"
bajar() { curl -fsSL --retry 3 "https://nodejs.org/dist/$NODE/$1" -o "$2"; }
bajar win-x64/node.exe "$T/node.exe"
echo "$(cat node.sha256)  $T/node.exe" | sha256sum -c -
curl -fsSL --retry 3 "https://raw.githubusercontent.com/nodejs/node/$NODE/LICENSE" -o "$T/LICENCIA-node.txt"
cp ../dist-local/servidor.mjs ../dist-local/comanda-android.apk "$T/"; cp -r ../dist-local/app "$T/app"; cp -r ../dist-local/lector "$T/lector"
{ printf '\xff\xfe'; iconv -f UTF-8 -t UTF-16LE tarea.xml; } > "$T/tarea.xml"
VERSION=$(node -p "require('../package.json').version")
R=$(realpath "$S")
makensis -V2 -WX "-DSALIDA=$R/archivos/Comanda.exe" abrir.nsi
makensis -V2 -WX "-DSALIDA=$R/ComandaInstalador.exe" "-DARCHIVOS=$R/archivos" "-DVERSION=$VERSION" comanda.nsi
(cd "$S" && sha256sum ComandaInstalador.exe | tee ComandaInstalador.exe.sha256)
