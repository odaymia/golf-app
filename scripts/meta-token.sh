#!/bin/sh
# Save Meta's client token in this Mac's Keychain, for upload-ios.sh.
#   npm run meta:token
# Where to find it: developers.facebook.com -> My Apps -> Scribble Golf Club ->
# App settings -> Advanced -> Security -> Client token. NOT the App secret.
# It isn't shown as you paste, and it never goes in the repo (which is public).
set -e
echo "Paste the CLIENT TOKEN (App settings -> Advanced -> Security), then press Return."
echo "Not the App secret. Nothing shows while you paste."
stty -echo 2>/dev/null || true
trap 'stty echo 2>/dev/null || true' EXIT
IFS= read -r TOKEN
TOKEN=$(printf %s "$TOKEN" | tr -d '[:space:]')
if ! printf %s "$TOKEN" | grep -Eq '^[0-9a-f]{32}$'; then
  echo "That doesn't look like a client token (32 letters and numbers). Nothing was saved."
  exit 1
fi
security add-generic-password -U -a "$USER" -s scribble-meta-client-token -w "$TOKEN"
echo "Saved in the Keychain."
