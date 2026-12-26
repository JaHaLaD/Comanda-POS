#!/usr/bin/env bash
# Levanta un Android emulado y corre probar.mjs. Pensado para GitHub Actions (necesita /dev/kvm).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
# avdmanager y emulator no siempre buscan en la misma carpeta.
export ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
I="system-images;android-34;google_apis;x86_64"
yes | sdkmanager --install "$I" emulator platform-tools > /dev/null || true
echo no | avdmanager create avd -n prueba -k "$I" -d pixel_6 --force
L=${RUNNER_TEMP:-/tmp}/emulador.log
emulator -avd prueba -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 > "$L" 2>&1 &
E=$!
for i in $(seq 200); do
  [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break
  if ! kill -0 $E 2>/dev/null || [ "$i" = 200 ]; then echo 'El Android emulado no encendió:'; tail -40 "$L"; exit 1; fi
  sleep 2
done
adb shell 'settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; wm dismiss-keyguard'
node android/probar.mjs "${1:-fotos-android}"
