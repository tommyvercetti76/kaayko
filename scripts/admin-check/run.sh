#!/bin/sh
# A fresh private copy, the click-through, then everything this started is stopped.
#   sh scripts/admin-check/run.sh              (SIZE=1000 for a big catalogue, PART=editor for one part)
cd "$(dirname "$0")" || exit 1
log=$(mktemp); node stack.cjs > "$log" 2>&1 & pid=$!
trap 'kill -TERM $pid 2>/dev/null; wait $pid 2>/dev/null' EXIT INT TERM
n=0; until grep -q READY "$log"; do n=$((n+1)); if [ $n -gt 120 ] || ! kill -0 $pid 2>/dev/null; then tail -20 "$log"; exit 1; fi; sleep 0.5; done
node "${SCRIPT:-journey.mjs}"
