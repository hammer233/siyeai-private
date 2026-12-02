#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
fail() { printf '安装失败：%s\n' "$*" >&2; exit 1; }

ref=""
home="${ST_HOME:-/opt/sillytavern-private-edition}"
port="${ST_PORT:-18000}"
domain="${ST_DOMAIN:-}"
while (($#)); do
    case "$1" in
        --ref) (($# >= 2)) || fail '缺少提交 SHA'; ref="$2"; shift 2 ;;
        --dir) (($# >= 2)) || fail '缺少安装路径'; home="$2"; shift 2 ;;
        *) fail "未知参数 $1" ;;
    esac
done
[[ "$ref" =~ ^[0-9a-f]{40}$ ]] || fail '请通过 --ref 指定仓库的完整提交 SHA'
[[ "$home" =~ ^/[-A-Za-z0-9._/]+$ && "$home" != / && "$home" != */.. && "$home" != */../* ]] || fail '安装目录必须是安全的绝对路径'
for bin in curl tar docker flock openssl; do command -v "$bin" >/dev/null || fail "缺少 $bin"; done
docker info >/dev/null 2>&1 || fail '无法连接 Docker。请使用有 Docker 权限的账户。'
docker compose version >/dev/null 2>&1 || fail '需要 Docker Compose v2'
mkdir -p -- "$home"
home="$(cd -- "$home" && pwd -P)"
[[ "$home" =~ ^/[-A-Za-z0-9._/]+$ && "$home" != / ]] || fail '解析后的安装路径无效'
exec 9>"$home/.deploy.lock"
flock -n 9 || fail '已有部署或维护任务在运行'
stage="$(mktemp -d "$home/.stage.XXXXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
settings="$home/settings.env"
if [[ -f "$settings" ]]; then
    [[ -z "${ST_PORT:-}" || "$port" == "$(sed -n 's/^ST_PORT=//p' "$settings")" ]] || fail '升级时请使用首次设置的端口'
    [[ -z "${ST_DOMAIN:-}" || "$domain" == "$(sed -n 's/^ST_DOMAIN=//p' "$settings")" ]] || fail '升级时请使用首次设置的域名'
else
    [[ "$port" =~ ^[1-9][0-9]{0,4}$ && "$port" -le 65535 ]] || fail 'ST_PORT 无效'
    if [[ -n "$domain" ]]; then
        [[ ${#domain} -le 253 && "$domain" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$ ]] || fail 'ST_DOMAIN 必须为 DNS 域名'
    fi
fi

mkdir -p -- "$home/releases"
release="$home/releases/$ref"
if [[ ! -d "$release" ]]; then
    curl -fsSL --retry 2 --connect-timeout 12 --proto '=https' \
        "https://codeload.github.com/hammer233/siyeai-private/tar.gz/$ref" -o "$stage/release.tar.gz"
    mkdir -- "$stage/src"
    tar -xzf "$stage/release.tar.gz" --strip-components=1 -C "$stage/src"
    [[ -f "$stage/src/docker-compose.yml" && -f "$stage/src/deploy/control.sh" ]] || fail '归档缺少部署文件'
    mv -- "$stage/src" "$release"
fi

if [[ ! -f "$settings" ]]; then
    uid="${ST_UID:-$(id -u)}"
    gid="${ST_GID:-$(id -g)}"
    [[ "$uid" == 0 ]] && uid=1000
    [[ "$gid" == 0 ]] && gid=1000
    [[ "$uid" =~ ^[1-9][0-9]{0,8}$ && "$gid" =~ ^[1-9][0-9]{0,8}$ ]] || fail 'UID 或 GID 无效'
    if [[ -e "$home/runtime/config/config.yaml" ]]; then
        fail '发现已有配置，缺少安装状态。请使用另一个目录。'
    fi
    mkdir -p -- "$home/runtime"/{config,data,plugins,backups}
    password="$(openssl rand -hex 24)"
    {
        printf 'listen: true\nwhitelistMode: false\nbasicAuthMode: true\n'
        printf 'basicAuthUser:\n  username: "tavern"\n  password: "%s"\n' "$password"
        printf 'enableUserAccounts: false\nallowKeysExposure: false\n'
        if [[ -n "$domain" ]]; then
            printf 'hostWhitelist:\n  enabled: true\n  hosts:\n    - "%s"\n' "$domain"
        fi
    } > "$home/runtime/config/config.yaml"
    printf 'ST_HOME=%s\nST_PORT=%s\nST_DOMAIN=%s\nST_UID=%s\nST_GID=%s\n' \
        "$home" "$port" "$domain" "$uid" "$gid" > "$stage/settings.env"
    mv -- "$stage/settings.env" "$settings"
fi

# The inherited lock remains owned by this installer until the operation ends.
ST_DEPLOY_LOCK_HELD=1 bash "$release/deploy/control.sh" --dir "$home" switch "$ref"
