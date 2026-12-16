#!/usr/bin/env bash
# Build and install the rad desktop app on the Mac. See docs/operations/rad-fork-deploy.md.
# Run from the fork checkout after pulling rad:
#   RAD_SIGN_ID=<cert-sha1> bash scripts/rad-mac-update.sh <version>
# Keep `set -euo pipefail` and the checks before the lines that change /Applications:
# without them an empty $NAME makes the next lines act on /Applications itself.
set -euo pipefail
V="${1:?usage: rad-mac-update.sh <version>}"
SIGN_ID="${RAD_SIGN_ID:?set RAD_SIGN_ID to the Apple Development certificate SHA-1}"
cd "$(git rev-parse --show-toplevel)"
[ "$(git branch --show-current)" = "rad" ] || { echo "Check out rad first."; exit 1; }

vp i
node scripts/update-release-package-versions.ts "$V"
vp run build:desktop:bundle
vp run dist:desktop:dmg:arm64
DMG="release/T3-Code-$V-arm64.dmg"; [ -f "$DMG" ]
MNT=$(hdiutil attach "$DMG" -nobrowse | grep -o '/Volumes/.*' | head -1); [ -d "$MNT" ]
APP=$(ls -d "$MNT"/*.app | head -1); NAME=$(basename "$APP"); [ -n "$NAME" ] && [ -d "$APP" ]
osascript -e "quit app \"${NAME%.app}\"" || true; sleep 2
mkdir -p ~/T3-app-backup
if [ -d "/Applications/$NAME" ]; then
  rm -f ~/T3-app-backup/"${NAME%.app}-previous.zip"
  ditto -c -k --keepParent "/Applications/$NAME" ~/T3-app-backup/"${NAME%.app}-previous.zip"
  rm -rf "/Applications/$NAME"
fi
ditto "$APP" "/Applications/$NAME"
hdiutil detach "$MNT"
codesign --force --deep --sign "$SIGN_ID" "/Applications/$NAME"
codesign --verify --deep --strict "/Applications/$NAME"
xattr -cr "/Applications/$NAME"
# The version step changes every package.json; restore them so the next pull is clean.
git restore .
open "/Applications/$NAME"
echo "Installed $NAME $V"
