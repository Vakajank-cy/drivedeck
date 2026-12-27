#!/usr/bin/env bash
# Makes DriveDeck-Setup-<version>.exe from dist/win-unpacked with Nova Setup and DriveDeck's own window.
#   bash installer/build.sh path/to/nova-setup
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
nova="$(cd "${1:?path to a nova-setup checkout}" && pwd)"
v="$(node -p "require('$root/package.json').version")"
out="$root/dist/DriveDeck-Setup-$v.exe"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
cp -r "$nova/." "$tmp/nova"; cd "$tmp/nova"
cp "$root/installer/ui.html" cmd/setup/ui.html
pub="Vakaris Jonas Jankauskas"
go run ./cmd/winres -icon "$root/installer/icon.png" -name "DriveDeck Setup" -desc "DriveDeck installer" -version "$v" -publisher "$pub" -file "$(basename "$out")" -out cmd/setup/rsrc_windows_amd64.syso
GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o "$tmp/stub.exe" ./cmd/setup
go run ./cmd/pack -stub "$tmp/stub.exe" -dir "$root/dist/win-unpacked" -out "$out" \
  -name DriveDeck -version "$v" -exe DriveDeck.exe -icon "$root/installer/icon.png" -id com.vakajank.drivedeck \
  -accent "#ffd65c" -accent2 "#3aa9ff" -publisher "$pub" -license "$root/LICENSE" \
  -url "https://github.com/Vakajank-cy/drivedeck" -data '%APPDATA%\DriveDeck' \
  -desc "Your PC becomes a car screen: Android Auto and CarPlay with your own phone." \
  -desc-lt "Kompiuteris tampa automobilio ekranu: „Android Auto“ ir „CarPlay“ su tavo telefonu." \
  -desc-ru "Компьютер становится экраном автомобиля: Android Auto и CarPlay с твоим телефоном."
