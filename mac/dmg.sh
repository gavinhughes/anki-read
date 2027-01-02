#!/bin/sh
# Makes mac/build/Anki-Read.dmg, the download for other people. It's for Macs with the kind of processor this one has.
# Signed without a name, so macOS asks people to approve it once. A Developer ID and notarization would end that.
set -eu
cd "$(dirname "$0")"
node --test ../test/site.test.mjs      # the website is brought up to date with every release
SIGN=- ./build.sh
D=build/dmg; rm -rf "$D" build/Anki-Read.dmg; mkdir "$D"
cp -R "build/Anki Read.app" "$D/"; ln -s /Applications "$D/Applications"
hdiutil create -quiet -volname "Anki Read" -srcfolder "$D" -format ULMO build/Anki-Read.dmg
rm -rf "$D"
echo "Built mac/build/Anki-Read.dmg"
