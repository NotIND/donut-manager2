#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
umask 077
if [[ ${1:-} == --public ]]; then
  export DASHBOARD_PUBLIC=1
fi
if [[ ${EUID} -eq 0 ]]; then
  echo 'Warning: use a regular user rather than root whenever possible.' >&2
fi
if [[ -n ${TERMUX_VERSION:-} ]]; then
  pkg install -y nodejs-lts git
else
  missing=()
  for pair in 'curl:curl' 'git:git' 'xz:xz-utils' 'openssl:openssl'; do
    command -v "${pair%%:*}" >/dev/null || missing+=("${pair#*:}")
  done
  if ((${#missing[@]})); then
    if [[ ${EUID} -eq 0 ]]; then elevate=(); else elevate=(sudo); fi
    "${elevate[@]}" apt-get update
    "${elevate[@]}" apt-get install -y ca-certificates "${missing[@]}"
  fi
fi
export PATH="$PWD/.runtime/node/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)'; then
  if [[ -n ${TERMUX_VERSION:-} ]]; then
    echo 'Termux needs Node.js 22 or newer. Update nodejs-lts first.' >&2; exit 1
  fi
  case $(uname -m) in x86_64) arch=x64;; aarch64|arm64) arch=arm64;; *) echo 'Unsupported CPU architecture for automatic Node install.' >&2; exit 1;; esac
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  base=https://nodejs.org/dist/latest-v24.x
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  archive=$(awk -v a="linux-$arch.tar.xz" '$2 ~ a"$" {print $2; exit}' "$tmp/SHASUMS256.txt")
  [[ -n $archive ]]
  curl -fsSL "$base/$archive" -o "$tmp/$archive"
  (cd "$tmp"; grep -F "  $archive" SHASUMS256.txt | sha256sum -c -)
  mkdir -p .runtime/node
  tar -xJf "$tmp/$archive" -C .runtime/node --strip-components=1
fi
# Force public HTTPS Git transport rather than requiring a GitHub SSH key.
export GIT_CONFIG_COUNT=2
export GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf
export GIT_CONFIG_VALUE_0=ssh://git@github.com/
export GIT_CONFIG_KEY_1=url.https://github.com/.insteadOf
export GIT_CONFIG_VALUE_1=git@github.com:
npm ci --allow-git=all --no-audit --no-fund
if [[ ${DASHBOARD_PUBLIC:-0} == 1 ]]; then
  if [[ -z ${PUBLIC_IP:-} ]]; then
    read -r -p 'VPS public IPv4 address: ' PUBLIC_IP
  fi
  export PUBLIC_IP
  node -e 'if(require("node:net").isIP(process.env.PUBLIC_IP)!==4) { console.error("Enter a valid public IPv4 address"); process.exit(1) }'
  mkdir -p data
  if [[ ! -s data/tls-key.pem || ! -s data/tls-cert.pem || $(cat data/tls-ip 2>/dev/null || true) != "$PUBLIC_IP" ]] || ! openssl x509 -checkend 86400 -noout -in data/tls-cert.pem >/dev/null 2>&1; then
    openssl req -x509 -newkey rsa:3072 -sha256 -nodes -days 365 -keyout data/tls-key.pem -out data/tls-cert.pem -subj "/CN=$PUBLIC_IP" -addext "subjectAltName=IP:$PUBLIC_IP"
    printf '%s' "$PUBLIC_IP" > data/tls-ip
  fi
  chmod 600 data/tls-key.pem
  echo 'Verify this certificate SHA-256 fingerprint through your trusted SSH session:'
  openssl x509 -in data/tls-cert.pem -noout -fingerprint -sha256
fi
exec npm start
