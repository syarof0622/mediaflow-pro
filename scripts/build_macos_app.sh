#!/usr/bin/env bash
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_NAME="Media Flow Pro"
BUNDLE_ID="id.web.jtrends.mediaflowpro"
VERSION="1.0.0"

BUILD_DIR="$ROOT_DIR/macos-build"
APP_BUNDLE="$BUILD_DIR/$APP_NAME.app"
DMG_PATH="$BUILD_DIR/$APP_NAME.dmg"
ZIP_PATH="$BUILD_DIR/$APP_NAME-macOS.zip"
ICONSET_DIR="$BUILD_DIR/AppIcon.iconset"
DMG_STAGING="$BUILD_DIR/dmg-staging"

echo "==> 1/5 Building Vite production web assets..."
cd "$ROOT_DIR"
if [ "${SKIP_VITE_BUILD:-0}" != "1" ]; then
  npm run build
fi

echo "==> 2/5 Preparing app bundle structure..."
rm -rf "$APP_BUNDLE" "$DMG_PATH" "$ZIP_PATH" "$ICONSET_DIR" "$DMG_STAGING"
mkdir -p "$APP_BUNDLE/Contents/MacOS"
mkdir -p "$APP_BUNDLE/Contents/Resources/web/config"

cp -R "$ROOT_DIR/dist/"* "$APP_BUNDLE/Contents/Resources/web/"
if [ -f "$ROOT_DIR/config/runtime-config.json" ]; then
  cp "$ROOT_DIR/config/runtime-config.json" "$APP_BUNDLE/Contents/Resources/web/config/runtime-config.json"
fi

echo "==> 3/5 Generating macOS AppIcon.icns..."
mkdir -p "$ICONSET_DIR"
ICON_PNG="$BUILD_DIR/AppIcon-1024.png"
swift "$ROOT_DIR/macos-app/generate_icon.swift" "$ICON_PNG"

for sz in 16 32 64 128 256 512 1024; do
  sips -z $sz $sz "$ICON_PNG" --out "$ICONSET_DIR/icon_${sz}.png" >/dev/null
done

python3 - "$ICONSET_DIR" "$APP_BUNDLE/Contents/Resources/AppIcon.icns" << 'PYEOF'
import os, struct, sys

src_dir, out_icns = sys.argv[1], sys.argv[2]
mapping = [
    (b'icp4', 'icon_16.png'),
    (b'icp5', 'icon_32.png'),
    (b'icp6', 'icon_64.png'),
    (b'ic07', 'icon_128.png'),
    (b'ic08', 'icon_256.png'),
    (b'ic09', 'icon_512.png'),
    (b'ic10', 'icon_1024.png'),
    (b'ic11', 'icon_32.png'),
    (b'ic12', 'icon_64.png'),
    (b'ic13', 'icon_256.png'),
    (b'ic14', 'icon_512.png'),
]
chunks = []
for ostype, fname in mapping:
    with open(os.path.join(src_dir, fname), 'rb') as f:
        data = f.read()
    chunks.append(ostype + struct.pack('>I', len(data) + 8) + data)
body = b''.join(chunks)
with open(out_icns, 'wb') as f:
    f.write(b'icns' + struct.pack('>I', len(body) + 8) + body)
PYEOF
rm -rf "$ICONSET_DIR" "$ICON_PNG"

API_ORIGIN="${VITE_CPANEL_PROXY_TARGET:-$(grep -oE 'https://[a-zA-Z0-9.-]+' "$ROOT_DIR/vite.config.ts" | head -n 1 || true)}"

echo "==> 4/5 Compiling native Swift + SwiftUI macOS binary..."
swiftc -O -parse-as-library \
  -framework Cocoa \
  -framework WebKit \
  -framework SwiftUI \
  -framework ServiceManagement \
  -framework Security \
  -framework UserNotifications \
  "$ROOT_DIR/macos-app/MediaFlowProApp.swift" \
  "$ROOT_DIR/macos-app/DailyTasksWidgetView.swift" \
  -o "$APP_BUNDLE/Contents/MacOS/MediaFlowPro"

cat > "$APP_BUNDLE/Contents/Info.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>$APP_NAME</string>
  <key>CFBundleDisplayName</key>
  <string>$APP_NAME</string>
  <key>CFBundleIdentifier</key>
  <string>$BUNDLE_ID</string>
  <key>CFBundleVersion</key>
  <string>$VERSION</string>
  <key>CFBundleShortVersionString</key>
  <string>$VERSION</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>MediaFlowPro</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>MFPApiOrigin</key>
  <string>$API_ORIGIN</string>
</dict>
</plist>
PLIST

echo "==> 5/5 Signing app bundle and creating macOS package..."
codesign --force --deep --sign - "$APP_BUNDLE"
codesign --verify --deep --strict "$APP_BUNDLE"

ditto -c -k --sequesterRsrc --keepParent "$APP_BUNDLE" "$ZIP_PATH"

mkdir -p "$DMG_STAGING"
cp -R "$APP_BUNDLE" "$DMG_STAGING/"
ln -s /Applications "$DMG_STAGING/Applications"

if hdiutil create -volname "$APP_NAME" -srcfolder "$DMG_STAGING" -ov -format UDZO "$DMG_PATH" 2>/dev/null; then
  echo "DMG file   : $DMG_PATH"
else
  rm -f "$DMG_PATH"
  echo "Note: DMG creation skipped in this environment (run this script in macOS Terminal if you also want a .dmg)."
fi

rm -rf "$DMG_STAGING"

echo "==> Done!"
echo "App bundle : $APP_BUNDLE"
echo "ZIP archive: $ZIP_PATH"
du -sh "$APP_BUNDLE" "$ZIP_PATH"
