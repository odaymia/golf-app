#!/bin/sh
# Build the iPhone app and upload it to App Store Connect (TestFlight).
#   npm run upload:ios
# Needs Xcode signed in with the Apple Developer account (team 3ZB5783FXR).
# Each upload gets a new build number (the date and time), so Apple never
# rejects it as a duplicate; the version shown to people (MARKETING_VERSION
# in Xcode, e.g. 1.0) only changes when you change it.
set -e
cd "$(dirname "$0")/.."
BUILD=$(date +%Y%m%d%H%M)
OUT="${TMPDIR:-/tmp}/scribble-ios-$BUILD"
npm run build:native
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$OUT/Scribble.xcarchive" \
  -allowProvisioningUpdates CURRENT_PROJECT_VERSION="$BUILD" archive
xcodebuild -exportArchive -archivePath "$OUT/Scribble.xcarchive" \
  -exportOptionsPlist ios/ExportOptions.plist -exportPath "$OUT/export" -allowProvisioningUpdates
echo "Uploaded build $BUILD. It shows in App Store Connect -> TestFlight after Apple processes it (10-30 min)."
