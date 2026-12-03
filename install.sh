#!/usr/bin/env bash
set -euo pipefail
repo=${DONUT_REPO:-https://github.com/notind/donut-manager.git}
dir=${DONUT_DIR:-$HOME/donut-manager}
if [[ -n ${TERMUX_VERSION:-} ]]; then
  pkg install -y git
else
  if [[ $EUID == 0 ]]; then elevate=(); else elevate=(sudo); fi
  if ! command -v git >/dev/null; then
    "${elevate[@]}" apt-get update
    "${elevate[@]}" apt-get install -y git ca-certificates
  fi
fi
if [[ -d $dir/.git ]]; then
  git -C "$dir" pull --ff-only
else
  git clone "$repo" "$dir"
fi
exec bash "$dir/start.sh" "$@"
