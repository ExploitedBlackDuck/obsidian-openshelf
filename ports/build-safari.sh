#!/bin/bash
# Optional local macOS build check. Requires Xcode and the Safari ZIP.
set -eu
cd "$(dirname "$0")/.."
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
work=$(mktemp -d "${TMPDIR:-/tmp}/openshelf.XXXXXX")
echo "Build directory $work"
unzip -q dist/OpenShelf-Safari-0.2.1.zip -d "$work/extension"
cd "$work"
xcrun safari-web-extension-packager "$work/extension" --project-location "$work" \
  --app-name OpenShelf --bundle-identifier com.offbydefault.OpenShelf \
  --macos-only --swift --copy-resources --no-open --no-prompt
cd OpenShelf
xcodebuild -project OpenShelf.xcodeproj -scheme OpenShelf -configuration Release \
  -derivedDataPath "$work/derived" CODE_SIGNING_ALLOWED=NO \
  MARKETING_VERSION=0.2.1 CURRENT_PROJECT_VERSION=1 build
