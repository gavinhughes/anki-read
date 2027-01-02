#!/bin/sh
# Builds "Anki Read.app", with the engine and its own copy of Node inside: mac/build.sh
# Signed with the free Apple Development certificate from Xcode if there is one, so macOS knows an update is the same app.
# mac/dmg.sh makes the download for other people.
set -eu
cd "$(dirname "$0")"
V=26.15.1
case "$(uname -m)" in
  arm64) A=arm64; SUM=61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515 ;;
  *) A=x64; SUM=e03baed9ebdf74d98987bff133984d3546458ace517fe6669c6e995ff0c61a32 ;;
esac
N=node-v$V-darwin-$A; mkdir -p build/cache
if ! echo "$SUM  build/cache/$N.tar.gz" | shasum -a 256 -c - >/dev/null 2>&1; then
  curl -fsSL -o "build/cache/$N.tar.gz" "https://nodejs.org/dist/v$V/$N.tar.gz"
  echo "$SUM  build/cache/$N.tar.gz" | shasum -a 256 -c -
fi
swift build -c release --product AnkiRead

APP="build/Anki Read.app"; C="$APP/Contents"; E="$C/Resources/engine"
rm -rf "$APP"; mkdir -p "$C/MacOS" "$C/Helpers" "$E"
cp "$(swift build -c release --show-bin-path)/AnkiRead" "$C/MacOS/AnkiRead"; strip -S -x "$C/MacOS/AnkiRead"      # without the names of folders on this Mac
# Swift marks an app as made for the oldest macOS it runs on, and newer ones would then show it in an old style.
vtool -set-build-version macos 14.0 "$(xcrun --sdk macosx --show-sdk-version)" -replace -output "$C/MacOS/AnkiRead" "$C/MacOS/AnkiRead" 2>/dev/null
tar -xzf "build/cache/$N.tar.gz" -C build/cache "$N/bin/node" "$N/LICENSE"
cp "build/cache/$N/bin/node" "$C/Helpers/node"; cp "build/cache/$N/LICENSE" "$C/Resources/Node license.txt"; cp ../LICENSE "$C/Resources/"
(cd ../addon && zip -qX "$OLDPWD/$C/Resources/Anki Read.ankiaddon" __init__.py manifest.json config.json config.md)
cp ../addon/manifest.json "$C/Resources/addon.json"      # its version: raise it with every change to the add-on, and the app offers the update
cp ../main.mjs ../package.json ../package-lock.json "$E/"; cp -R ../engine "$E/"
# --install-links copies own-ai in, instead of linking to its folder on this Mac.
cp -R ../node_modules "$E/"; [ ! -L "$E/node_modules/own-ai" ] || { echo "Run: npm install --install-links"; exit 1; }

# The icon, from the project's SVG.
I=build/AppIcon.iconset; rm -rf "$I"; mkdir -p "$I"
sips -s format png -z 1024 1024 ../assets/icon.svg --out build/icon.svg.png >/dev/null
for s in 16 32 128 256 512; do
  sips -z $s $s build/icon.svg.png --out "$I/icon_${s}x$s.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) build/icon.svg.png --out "$I/icon_${s}x$s@2x.png" >/dev/null
done
iconutil -c icns "$I" -o "$C/Resources/AppIcon.icns"

cat > "$C/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>io.github.gavinhughes.anki-read</string><key>CFBundleName</key><string>Anki Read</string>
<key>CFBundleExecutable</key><string>AnkiRead</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleShortVersionString</key><string>0.2.2</string><key>CFBundleVersion</key><string>4</string>
<key>LSMinimumSystemVersion</key><string>14.0</string><key>LSApplicationCategoryType</key><string>public.app-category.education</string>
<key>NSHighResolutionCapable</key><true/>
<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>A note in Anki Read</string><key>CFBundleURLSchemes</key><array><string>anki-read</string></array></dict></array>
</dict></plist>
P
cat > build/node.entitlements <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/><key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/></dict></plist>
P
SIGN=${SIGN:-$(security find-identity -v -p codesigning | awk '/"Apple Development: /{print $2; exit}')}
codesign --force --timestamp=none --options runtime --entitlements build/node.entitlements -s "${SIGN:--}" "$C/Helpers/node"
codesign --force --timestamp=none --options runtime -s "${SIGN:--}" "$APP"
codesign --verify --deep --strict "$APP"
echo "Built mac/$APP"
