#!/bin/sh
# Build the iPhone app and upload it to App Store Connect (TestFlight).
#   npm run upload:ios
#   npm run upload:ios -- --no-upload   # build and check only, nothing is sent
# Needs Xcode signed in with the Apple Developer account (team 3ZB5783FXR),
# and Meta's client token in the Keychain (npm run meta:token, once).
# Each upload gets a new build number (the date and time), so Apple never
# rejects it as a duplicate; the version shown to people (MARKETING_VERSION
# in Xcode, e.g. 1.0) only changes when you change it.
set -e -o pipefail # a failed build stops here even though its log is piped
cd "$(dirname "$0")/.."
BUILD=$(date +%Y%m%d%H%M)
OUT="${TMPDIR:-/tmp}/scribble-ios-$BUILD"

# Without the token the app works but Meta's ad measurement is off, so stop.
META_CLIENT_TOKEN="${META_CLIENT_TOKEN:-$(security find-generic-password -a "$USER" -s scribble-meta-client-token -w 2>/dev/null || true)}"
if [ -z "$META_CLIENT_TOKEN" ]; then
  echo "Meta's client token isn't on this Mac yet. Run: npm run meta:token   (docs/meta-ads.md)"
  exit 1
fi
# Passed in a private temporary file, and hidden in the build log.
CONFIG=$(mktemp "${TMPDIR:-/tmp}/scribble-meta.XXXXXX")
trap 'rm -f "$CONFIG"' EXIT
echo "META_CLIENT_TOKEN = $META_CLIENT_TOKEN" > "$CONFIG"

npm run build:native
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/Scribble.xcarchive" -xcconfig "$CONFIG" \
  -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$BUILD" archive |
  sed 's/META_CLIENT_TOKEN = .*/META_CLIENT_TOKEN = (hidden)/'

# The finished app must carry Meta's app ID, the token and the tracking question.
PLIST="$OUT/Scribble.xcarchive/Products/Applications/App.app/Info.plist"
value() { /usr/libexec/PlistBuddy -c "Print :$1" "$PLIST" 2>/dev/null || true; }
if [ "$(value FacebookAppID)" != 2648339275638545 ] || [ "$(value FacebookClientToken)" != "$META_CLIENT_TOKEN" ] || [ -z "$(value NSUserTrackingUsageDescription)" ]; then
  echo "Meta's settings are missing from the built app. Nothing was uploaded."
  exit 1
fi
if [ "$1" = "--no-upload" ]; then
  echo "Built and checked, not uploaded: $OUT/Scribble.xcarchive"
  exit 0
fi

xcodebuild -exportArchive -archivePath "$OUT/Scribble.xcarchive" \
  -exportOptionsPlist ios/ExportOptions.plist -exportPath "$OUT/export" -allowProvisioningUpdates
echo "Uploaded build $BUILD. It shows in App Store Connect -> TestFlight after Apple processes it (10-30 min)."
