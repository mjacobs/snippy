#!/usr/bin/env bash
# Install the Snippy native-messaging host manifest for Helium and Google Chrome.
#
# Usage: ./install-host.sh <extension-id> [<extension-id> ...]
#
# Extension IDs are per-checkout for unpacked installs, so there is no safe
# default: pass yours explicitly. Pass more than one ID to allow several
# installs (an unpacked checkout and the Web Store build, say).
#
# The manifest is written for every supported browser whose profile directory
# exists, so a machine with both Helium and Chrome gets both.
set -euo pipefail

HOST_NAME="xyz.m4tt.snippy"
LEGACY_HOST_NAME="io.kenn.snippy"

if [[ $# -eq 0 ]]; then
  cat >&2 <<'EOF'
Usage: ./install-host.sh <extension-id> [<extension-id> ...]

Find your extension ID on the extensions page (chrome://extensions in both
Helium and Chrome): enable Developer mode in the top-right corner, then look
for the "ID" line on the Snippy card.
EOF
  exit 1
fi
for id in "$@"; do
  [[ "$id" =~ ^[a-p]{32}$ ]] || { echo "Invalid extension ID: $id" >&2; exit 1; }
done
SRC_HOST_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/snippy_host.py"

# Each browser reads native-messaging host manifests from its own per-OS
# directory; a manifest written anywhere else is silently ignored. List the
# browser's profile root and its NativeMessagingHosts directory, Helium first.
case "$(uname -s)" in
  Linux)
    CONFIG="${XDG_CONFIG_HOME:-$HOME/.config}"
    BROWSERS=(
      "Helium|$CONFIG/net.imput.helium"
      "Google Chrome|$CONFIG/google-chrome"
    )
    DATA_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/snippy"
    ;;
  Darwin)
    SUPPORT="$HOME/Library/Application Support"
    BROWSERS=(
      "Helium|$SUPPORT/net.imput.helium"
      "Google Chrome|$SUPPORT/Google/Chrome"
    )
    DATA_DIR="$SUPPORT/Snippy"
    ;;
  *)
    echo "Unsupported platform: $(uname -s). The helper supports Linux and macOS;" >&2
    echo "on Windows the native host would need a registry entry (not provided)." >&2
    exit 1
    ;;
esac

# Only install for browsers that have been run at least once: creating a
# profile directory for a browser that isn't installed would report a
# success nothing will ever see.
TARGETS=()
for entry in "${BROWSERS[@]}"; do
  [[ -d "${entry#*|}" ]] && TARGETS+=("$entry")
done
if [[ ${#TARGETS[@]} -eq 0 ]]; then
  echo "No supported browser profile found. Looked for:" >&2
  for entry in "${BROWSERS[@]}"; do echo "  ${entry%%|*}: ${entry#*|}" >&2; done
  echo "Start Helium or Chrome once, then re-run this installer." >&2
  exit 1
fi

# Copy the helper to a stable per-user location and point the launcher at
# the copy: referencing the checkout would silently break Quick Snip if the
# checkout is moved or deleted (the ambiguous native-host failure also
# blocks the downloads fallback). Re-run this installer to refresh the copy
# after updating the checkout. One launcher serves every browser.
mkdir -p "$DATA_DIR"
HOST_PATH="$DATA_DIR/snippy_host.py"
LAUNCHER="$DATA_DIR/$HOST_NAME.launcher.sh"
install -m 755 "$SRC_HOST_PATH" "$HOST_PATH"

# Browsers launch native hosts with their own (minimal) environment, not the
# terminal's PATH — on macOS a Homebrew python3 found here may be invisible
# to the browser. Resolve the interpreter now and bake its absolute path into
# a generated launcher, which is what the manifest points at.
PY3="$(command -v python3)" || { echo "python3 not found in PATH" >&2; exit 1; }
# shlex.quote so paths containing quotes/dollars/backticks can't become
# shell syntax inside the generated launcher.
PY3="$PY3" HOST_PATH="$HOST_PATH" "$PY3" - "$LAUNCHER" <<'EOF'
import os, shlex, sys
body = '#!/bin/sh\nexec %s %s "$@"\n' % (
    shlex.quote(os.environ["PY3"]),
    shlex.quote(os.environ["HOST_PATH"]),
)
with open(sys.argv[1], "w") as f:
    f.write(body)
EOF
chmod +x "$LAUNCHER"

echo "Installed native-messaging host $HOST_NAME:"
for entry in "${TARGETS[@]}"; do
  label="${entry%%|*}"
  host_dir="${entry#*|}/NativeMessagingHosts"
  manifest="$host_dir/$HOST_NAME.json"
  mkdir -p "$host_dir"

  # Encode with a real JSON encoder — a path containing quotes or backslashes
  # would silently corrupt a heredoc-interpolated manifest.
  HOST_NAME="$HOST_NAME" LAUNCHER="$LAUNCHER" "$PY3" - "$manifest" "$@" <<'EOF'
import json, os, sys
manifest = {
    "name": os.environ["HOST_NAME"],
    "description": "Snippy temp-file helper",
    "path": os.environ["LAUNCHER"],
    "type": "stdio",
    "allowed_origins": ["chrome-extension://%s/" % i for i in sys.argv[2:]],
}
with open(sys.argv[1], "w") as f:
    json.dump(manifest, f, indent=2)
    f.write("\n")
EOF

  # Earlier versions installed the host under a different name, with its
  # launcher beside the manifest. Nothing loads it any more.
  rm -f "$host_dir/$LEGACY_HOST_NAME.json" "$host_dir/$LEGACY_HOST_NAME.launcher.sh"

  echo "  $label: $manifest"
done
echo "  -> $LAUNCHER (python3: $PY3)"
echo "  -> $HOST_PATH"
for id in "$@"; do echo "  allowed origin: chrome-extension://$id/"; done
echo
echo "Reload the Snippy extension on each browser's extensions page for this to take effect."
