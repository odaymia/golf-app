#!/bin/sh
# Build the Android app for Google Play: a signed .aab file on the Desktop,
# to upload in Play Console.
#   npm run build:android
# Needs Java 21 and the Android tools in ~/Library/Android/sdk.
#
# The first run makes the upload key (it proves to Google that an update comes
# from us): the key is ~/.scribble/android-upload-key.jks and its password is
# in this Mac's Keychain ("scribble-android-upload-key"). Neither is ever in
# the repo, which is public. If the Mac is lost, Google can reset the upload
# key (Play Console -> App signing).
set -e
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-$(/usr/libexec/java_home -v 21)}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export SCRIBBLE_KEY_FILE="${SCRIBBLE_KEY_FILE:-$HOME/.scribble/android-upload-key.jks}"
NAME=scribble-android-upload-key

if [ -z "$SCRIBBLE_KEY_PASSWORD" ]; then
  if [ ! -f "$SCRIBBLE_KEY_FILE" ]; then
    echo "Making the upload key (first time only)…"
    security add-generic-password -U -a "$USER" -s "$NAME" -w "$(openssl rand -hex 24)"
  fi
  SCRIBBLE_KEY_PASSWORD="$(security find-generic-password -a "$USER" -s "$NAME" -w)"
  export SCRIBBLE_KEY_PASSWORD
fi
if [ ! -f "$SCRIBBLE_KEY_FILE" ]; then
  mkdir -p "$(dirname "$SCRIBBLE_KEY_FILE")"
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$SCRIBBLE_KEY_FILE" -alias upload \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Scribble Golf Club, O=Scribble Golf LLC, C=US" \
    -storepass:env SCRIBBLE_KEY_PASSWORD -keypass:env SCRIBBLE_KEY_PASSWORD
  chmod 600 "$SCRIBBLE_KEY_FILE"
fi

# Minutes since 1970: always higher than the last build.
SCRIBBLE_BUILD=$(($(date +%s) / 60))
export SCRIBBLE_BUILD
npm run build:native
(cd android && ./gradlew bundleRelease --console=plain -q)
VERSION=$(sed -n 's/.*versionName "\(.*\)"/\1/p' android/app/build.gradle)
OUT="${OUT_DIR:-$HOME/Desktop}/Scribble-$VERSION-$SCRIBBLE_BUILD.aab"
cp android/app/build/outputs/bundle/release/app-release.aab "$OUT"
echo "Ready for Play Console: $OUT"
