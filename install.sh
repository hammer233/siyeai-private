#!/usr/bin/env bash
set -euo pipefail
umask 022
mode=mock
case "${1:-}" in
  --browser) mode=browser ;;
  --mock|"") ;;
  *) echo 'Usage: sudo bash install.sh [--mock|--browser]' >&2; exit 2 ;;
esac
cd -- "$(dirname -- "$0")"
rev=2ce445c1e1760eaf73b713822f8c554318a0a3e3
dest=/opt/gemini-private
conf=/etc/gemini-private.env
unit=/etc/systemd/system/gemini-private.service
if [[ $EUID != 0 ]]; then
  echo 'Run with sudo bash install.sh' >&2
  exit 1
fi
exec 9>/run/lock/gemini-private-install.lock
flock -n 9 || { echo 'Another installation is running.' >&2; exit 1; }
if [[ -e $dest || -e $conf || -e $unit || -d /var/lib/gemini-private ]]; then
  echo 'Existing installation or state detected. See README.md for recovery.' >&2
  exit 1
fi
if [[ -n $(ss -H -ltn 'sport = :18081') ]]; then
  echo 'Port 18081 is already in use.' >&2
  exit 1
fi
apt-get update
apt-get install -y git python3-venv ca-certificates
tmp=$(mktemp -d)
owned_dest=0
owned_conf=0
owned_unit=0
finish() {
  code=$?
  trap - EXIT
  if (( code != 0 )); then
    if (( owned_unit )); then
      systemctl disable --now gemini-private.service >/dev/null 2>&1 || true
      rm -f -- "$unit"
      systemctl daemon-reload || true
    fi
    if (( owned_conf )); then rm -f -- "$conf"; fi
    if (( owned_dest )); then rm -rf -- "$dest"; fi
  fi
  rm -rf -- "$tmp"
  exit "$code"
}
trap finish EXIT
if [[ $mode == browser && ! -x /usr/bin/google-chrome-stable ]]; then
  [[ $(dpkg --print-architecture) == amd64 ]] || { echo 'Automatic Chrome install requires amd64.' >&2; exit 1; }
  apt-get install -y curl
  curl --fail --silent --show-error --location --proto '=https' \
    https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb -o "$tmp/chrome.deb"
  apt-get install -y "$tmp/chrome.deb"
fi
git init -q "$tmp/upstream"
git -C "$tmp/upstream" fetch -q --depth=1 https://github.com/Lappercn/gemini-pro.git "$rev"
python3 -I build.py "$tmp/upstream" "$tmp/source"
install -d -m 0755 "$dest"
owned_dest=1
cp -R "$tmp/source/." "$dest/"
chmod -R a+rX "$dest"
python3 -m venv "$dest/.venv"
"$dest/.venv/bin/pip" --isolated install --only-binary=:all: -r "$dest/requirements.txt"
"$dest/.venv/bin/pip" check
"$dest/.venv/bin/pip" freeze > "$dest/installed-versions.txt"
install -m 0755 smoke.py "$dest/smoke.py"
install -m 0644 browser_preflight.py "$dest/browser_preflight.py"
owned_conf=1
(umask 077
python3 - <<'PY' > "$conf"
import secrets
print("API_KEY=" + secrets.token_urlsafe(32))
print("USERS=client:" + secrets.token_urlsafe(32) + ":1:4")
PY
printf 'BACKEND=%s\n' "$mode" >> "$conf"
cat >> "$conf" <<'ENV'
HOST=127.0.0.1
PORT=18081
DATA_DIR=/var/lib/gemini-private/data
STATE_DIR=/var/lib/gemini-private/state
MIN_WORKERS=1
MAX_WORKERS=1
METRICS_PREVIEW_CHARS=0
MOCK_FAIL_RATE=0
CHROME_PATH=/usr/bin/google-chrome-stable
ENV
)
install -m 0644 gemini-private.service "$unit"
owned_unit=1
systemctl daemon-reload
systemctl start gemini-private.service
if ! python3 "$dest/smoke.py" "$conf"; then
  systemctl stop gemini-private.service
  echo 'Verification failed. Inspect journalctl -u gemini-private before retrying.' >&2
  exit 1
fi
systemctl enable gemini-private.service
echo "Ready on 127.0.0.1:18081 in $mode mode."
