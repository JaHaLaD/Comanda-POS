#!/usr/bin/env bash
# Levanta un Android emulado y corre probar.mjs. Pensado para GitHub Actions (necesita /dev/kvm).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
I="system-images;android-34;google_apis;x86_64"
yes | sdkmanager --install "$I" emulator platform-tools > /dev/null || true
echo no | avdmanager create avd -n prueba -k "$I" -d pixel_6 --force
emulator -avd prueba -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 > "${RUNNER_TEMP:-/tmp}/emulador.log" 2>&1 &
timeout 420 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done'
adb shell 'settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; wm dismiss-keyguard'
node android/probar.mjs "${1:-fotos-android}"
