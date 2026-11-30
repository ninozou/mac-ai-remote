#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DEST="${1:-$HOME/Desktop/AI 遥控台.app}"

echo "==> Compiling native macOS Swift helpers..."
swiftc -O "$ROOT_DIR/bin/mac-scroll.swift" -o "$ROOT_DIR/bin/mac-scroll"
swiftc -O "$ROOT_DIR/bin/chatgpt-toggle-mode.swift" -o "$ROOT_DIR/bin/chatgpt-toggle-mode"
swiftc -O "$ROOT_DIR/bin/sidebar-task-switch.swift" -o "$ROOT_DIR/bin/sidebar-task-switch"
swiftc -O "$ROOT_DIR/bin/read-replies.swift" -o "$ROOT_DIR/bin/read-replies"
swiftc -O "$ROOT_DIR/bin/check-app-busy.swift" -o "$ROOT_DIR/bin/check-app-busy"

echo "==> Generating Retina AppIcon.icns..."
TMP_ICON_PNG="/tmp/mac_ai_remote_1024.png"
TMP_ICONSET="/tmp/MacAIRemoteAppIcon.iconset"
swift "$ROOT_DIR/bin/gen-icon.swift" "$TMP_ICON_PNG"
rm -rf "$TMP_ICONSET"
mkdir -p "$TMP_ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s "$TMP_ICON_PNG" --out "$TMP_ICONSET/icon_${s}x${s}.png" >/dev/null
  s2=$((s * 2))
  sips -z $s2 $s2 "$TMP_ICON_PNG" --out "$TMP_ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$TMP_ICONSET" -o "$ROOT_DIR/bin/AppIcon.icns"
rm -rf "$TMP_ICON_PNG" "$TMP_ICONSET"

echo "==> Building desktop app bundle at: $APP_DEST"
rm -rf "$APP_DEST"
mkdir -p "$APP_DEST/Contents/MacOS" "$APP_DEST/Contents/Resources"
cp "$ROOT_DIR/bin/AppIcon.icns" "$APP_DEST/Contents/Resources/AppIcon.icns"

cat > "$APP_DEST/Contents/Info.plist" << EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>AI 遥控台</string>
  <key>CFBundleDisplayName</key>
  <string>AI 遥控台</string>
  <key>CFBundleIdentifier</key>
  <string>com.mac.airemote</string>
  <key>CFBundleVersion</key>
  <string>1.1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>1.1.0</string>
  <key>CFBundleExecutable</key>
  <string>AIRemoteApp</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>AIRemoteProjectDir</key>
  <string>${ROOT_DIR}</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

swiftc -O -framework Cocoa -framework WebKit -framework ApplicationServices \
  "$ROOT_DIR/bin/AIRemoteApp.swift" -o "$APP_DEST/Contents/MacOS/AIRemoteApp"
codesign --force --deep --sign - "$APP_DEST" 2>/dev/null || true
touch "$APP_DEST"

echo "✅ Done! Launch \"$APP_DEST\" and grant Accessibility permission in macOS System Settings."
