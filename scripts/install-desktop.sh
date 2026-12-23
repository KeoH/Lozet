#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

ICON_BASE="$HOME/.local/share/icons/hicolor"
APPS_DIR="$HOME/.local/share/applications"

mkdir -p "$ICON_BASE/512x512/apps" "$ICON_BASE/128x128/apps" "$ICON_BASE/scalable/apps" "$APPS_DIR"

cp "$ROOT_DIR/src-tauri/icons/icon.png" "$ICON_BASE/512x512/apps/dev.lozet.studio.png"
cp "$ROOT_DIR/src-tauri/icons/128x128.png" "$ICON_BASE/128x128/apps/dev.lozet.studio.png"
cp "$ROOT_DIR/public/icon.svg" "$ICON_BASE/scalable/apps/dev.lozet.studio.svg"

if [[ -x "$ROOT_DIR/target/release/lozet" ]]; then
  EXEC_BIN="$ROOT_DIR/target/release/lozet"
elif [[ -x "$ROOT_DIR/target/debug/lozet" ]]; then
  EXEC_BIN="$ROOT_DIR/target/debug/lozet"
else
  EXEC_BIN="$ROOT_DIR/target/debug/lozet"
fi

cat > "$APPS_DIR/dev.lozet.studio.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Lozet
Comment=Pixel-perfect tileset, tilemap, and game level editor for KeoH Game Suite
Exec=${EXEC_BIN}
Icon=${ICON_BASE}/512x512/apps/dev.lozet.studio.png
Terminal=false
Categories=Graphics;2DGraphics;Game;Development;
StartupWMClass=dev.lozet.studio
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$ICON_BASE" || true
fi

echo "Installed Lozet desktop entry and icons for dev.lozet.studio (Exec=${EXEC_BIN})"
