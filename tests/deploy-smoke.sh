#!/usr/bin/env bash
set -Eeuo pipefail
source_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
scratch="$(mktemp -d)"
trap 'rm -rf -- "$scratch"' EXIT
home="$scratch/installation"
first="$(printf '%040d' 1)"
second="$(printf '%040d' 2)"
bad="$(printf '%040d' 3)"
mkdir -p "$scratch/bin" "$scratch/fixture/source"
cp -a "$source_dir/deploy" "$source_dir/docker-compose.yml" "$scratch/fixture/source/"
tar -czf "$scratch/release.tar.gz" -C "$scratch/fixture" source
export DEPLOY_TEST_ARCHIVE="$scratch/release.tar.gz" DEPLOY_TEST_LOG="$scratch/docker.log" DEPLOY_TEST_FAIL="$bad"
cat > "$scratch/bin/curl" <<'SH'
#!/usr/bin/env bash
while (($#)); do
    if [[ "$1" == -o ]]; then cp -- "$DEPLOY_TEST_ARCHIVE" "$2"; exit; fi
    shift
done
exit 1
SH
cat > "$scratch/bin/docker" <<'SH'
#!/usr/bin/env bash
printf '%s %s\n' "${ST_REF:-none}" "$*" >> "$DEPLOY_TEST_LOG"
if [[ "$*" == *' up '* && "${ST_REF:-}" == "$DEPLOY_TEST_FAIL" ]]; then exit 1; fi
exit 0
SH
chmod +x "$scratch/bin/"*
export PATH="$scratch/bin:$PATH"
invoke() { bash "$source_dir/deploy/install.sh" --dir "$home" --ref "$1"; }
control() { bash "$source_dir/deploy/control.sh" --dir "$home" "$@"; }
invoke "$first" >/dev/null
[[ "$(cat "$home/current")" == "$first" ]]
[[ "$(stat -c %a "$home/runtime/config/config.yaml")" == 600 ]]
secret="$(control credentials | sed -n 's/^密码：//p')"
[[ "$secret" =~ ^[a-f0-9]{48}$ ]]
if grep -qF "$secret" "$DEPLOY_TEST_LOG"; then exit 1; fi
printf 'persistent data' > "$home/runtime/data/sample"
invoke "$second" >/dev/null
[[ "$(cat "$home/current")" == "$second" && "$(cat "$home/previous")" == "$first" ]]
if invoke "$bad" >/dev/null 2>&1; then exit 1; fi
[[ "$(cat "$home/current")" == "$second" ]]
grep -F "$second" "$DEPLOY_TEST_LOG" | grep 'up -d' >/dev/null
control rollback >/dev/null
[[ "$(cat "$home/current")" == "$first" ]]
[[ "$(cat "$home/runtime/data/sample")" == 'persistent data' ]]
archive="$(control backup)"
[[ "$(stat -c %a "$archive")" == 600 ]]
printf 'changed' > "$home/runtime/data/sample"
control restore "$archive" --yes >/dev/null
[[ "$(cat "$home/runtime/data/sample")" == 'persistent data' ]]
printf '%s\n' 'PASS installer, upgrade, automatic rollback, manual rollback, private backup and restore (mock Docker)'
