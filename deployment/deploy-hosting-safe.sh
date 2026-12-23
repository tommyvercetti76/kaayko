#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# Keep the existing all-sites release intact for its existing callers.
if [[ $# -eq 0 ]]; then
  node "$ROOT_DIR/scripts/check-static-asset-refs.js"
  node "$ROOT_DIR/scripts/build-link-site.js"
  firebase deploy --config "$ROOT_DIR/firebase.json" --only hosting
  exit 0
fi

# Store releases are explicit. Invalid arguments must never fall through to
# the all-sites path. Promote the exact tested preview without rebuilding.
if [[ $# -ne 2 || ! "$2" =~ ^motion-[a-z0-9-]+$ ]]; then
  echo "Usage: $0 [--store-preview|--store-promote motion-<id>]" >&2
  exit 2
fi

cd "$ROOT_DIR"
case "$1" in
  --store-preview)
    if [[ -n "$(git status --porcelain --untracked-files=normal -- src firebase.json)" ]]; then
      echo "Use a clean release worktree with committed storefront changes." >&2
      exit 1
    fi
    npm run verify
    firebase hosting:channel:deploy "$2" --project kaaykostore --config "$ROOT_DIR/firebase.json" \
      --only kaay-store --expires 3d --no-authorized-domains
    ;;
  --store-promote)
    firebase hosting:clone "kaay-store:$2" kaay-store:live --project kaaykostore --config "$ROOT_DIR/firebase.json"
    ;;
  *) echo "Unknown release mode" >&2; exit 2 ;;
esac
