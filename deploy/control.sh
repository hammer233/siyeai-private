#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
fail() { printf '操作失败：%s\n' "$*" >&2; exit 1; }
home="${ST_HOME:-/opt/sillytavern-private-edition}"
if [[ "${1:-}" == --dir ]]; then
    (($# >= 2)) || fail '缺少安装目录'
    home="$2"; shift 2
fi
[[ -d "$home" ]] || fail '安装目录不存在'
home="$(cd -- "$home" && pwd -P)"
settings="$home/settings.env"
[[ -f "$settings" ]] || fail '尚未初始化'
get_setting() { sed -n "s/^$1=//p" "$settings"; }
export ST_HOME="$home" ST_PORT="$(get_setting ST_PORT)" ST_DOMAIN="$(get_setting ST_DOMAIN)"
export ST_UID="$(get_setting ST_UID)" ST_GID="$(get_setting ST_GID)"
if [[ "${ST_DEPLOY_LOCK_HELD:-0}" != 1 ]]; then
    exec 9>"$home/.deploy.lock"
    flock -n 9 || fail '已有维护任务在运行'
fi

project="st-private-$(printf '%s' "$home" | sha256sum | cut -c1-12)"
state="$home/current"
previous="$home/previous"
ref_valid() { [[ "$1" =~ ^[0-9a-f]{40}$ ]]; }
select_release() {
    ref_valid "$1" || fail '部署提交无效'
    export ST_REF="$1" ST_RELEASE_DIR="$home/releases/$1"
    [[ -f "$ST_RELEASE_DIR/docker-compose.yml" ]] || fail "发布目录不存在：$1"
    files=(-f "$ST_RELEASE_DIR/docker-compose.yml")
    [[ -z "$ST_DOMAIN" ]] || files+=(-f "$ST_RELEASE_DIR/deploy/compose.https.yml")
}
compose() { docker compose --project-name "$project" --project-directory "$home" --env-file "$settings" "${files[@]}" "$@"; }
current_ref() { [[ -f "$state" ]] || fail '尚无部署成功的版本'; cat -- "$state"; }
write_ref() { printf '%s\n' "$2" > "$1.tmp"; mv -f -- "$1.tmp" "$1"; }
up() { compose up -d --no-build --wait --wait-timeout 180; }

switch_release() {
    local target="$1" old=""
    [[ ! -f "$state" ]] || old="$(current_ref)"
    select_release "$target"
    compose config --quiet && compose build --pull || fail 'Compose 检查或镜像构建失败'
    if ! up; then
        if [[ -n "$old" && "$old" != "$target" ]]; then
            select_release "$old"
            up || printf '自动回滚启动失败，请检查容器日志。\n' >&2
        elif [[ -z "$old" ]]; then
            compose down >/dev/null 2>&1 || true
        fi
        fail '健康检查未通过'
    fi
    if [[ -n "$old" && "$old" != "$target" ]]; then write_ref "$previous" "$old"; fi
    write_ref "$state" "$target"
    printf '部署就绪：%s\n' "$target"
    if [[ -z "$ST_DOMAIN" ]]; then
        printf '本机入口：http://127.0.0.1:%s/\n' "$ST_PORT"
    else
        printf '公网入口：https://%s/\n' "$ST_DOMAIN"
    fi
    printf '用户名：tavern\n密码查看：bash %s/releases/%s/deploy/control.sh --dir %s credentials\n' "$home" "$target" "$home"
}

case "${1:-}" in
    switch) (($# == 2)) || fail '需要提交 SHA'; switch_release "$2" ;;
    rollback)
        [[ -f "$previous" ]] || fail '没有上一版可用'
        switch_release "$(cat -- "$previous")"
        ;;
    credentials)
        printf '用户名：tavern\n密码：'
        sed -nE 's/^  password: "?([a-f0-9]{48})"? *$/\1/p' "$home/runtime/config/config.yaml"
        ;;
    status|logs)
        select_release "$(current_ref)"
        if [[ "$1" == status ]]; then compose ps; else compose logs --tail=100; fi
        ;;
    backup)
        select_release "$(current_ref)"
        mkdir -p -- "$home/archives"
        stamp="$(date -u +%Y%m%dT%H%M%SZ)"
        saved="$(mktemp "$home/archives/st-$stamp-XXXXXXXX.tar.gz")"
        chmod 600 -- "$saved"
        compose stop
        if ! tar -czf "$saved" -C "$home/runtime" config data plugins backups; then
            rm -f -- "$saved"
            up || true
            fail '归档生成失败'
        fi
        up || fail "备份已保留于 $saved，但服务未恢复"
        printf '%s\n' "$saved"
        ;;
    restore)
        (($# == 3)) && [[ "$3" == --yes && -f "$2" ]] || fail '用法：restore <归档> --yes'
        select_release "$(current_ref)"
        command -v python3 >/dev/null || fail '恢复需要 Python 3.12 或更新版本'
        scratch="$(mktemp -d "$home/.restore.XXXXXXXX")"
        retain_restore=0
        trap 'if ((retain_restore)); then printf "恢复暂存目录已保留：%s\n" "$scratch" >&2; else rm -rf -- "$scratch"; fi' EXIT
        trap 'exit 130' INT
        trap 'exit 143' TERM
        mkdir -p -- "$scratch/new" "$scratch/old" "$scratch/rejected"
        python3 "$ST_RELEASE_DIR/deploy/validate-backup.py" "$2" "$scratch/new"
        compose stop
        retain_restore=1
        names=(config data plugins backups)
        moved=()
        installed=()
        undo_restore() {
            for name in "${installed[@]}"; do mv -- "$home/runtime/$name" "$scratch/rejected/$name" || return 1; done
            for name in "${moved[@]}"; do mv -- "$scratch/old/$name" "$home/runtime/$name" || return 1; done
            retain_restore=0
        }
        # Retain the live directories until the restored application becomes healthy.
        for name in "${names[@]}"; do
            if mv -- "$home/runtime/$name" "$scratch/old/$name"; then
                moved+=("$name")
            else
                undo_restore; up || true; fail '原目录暂存失败'
            fi
            if mv -- "$scratch/new/$name" "$home/runtime/$name"; then
                installed+=("$name")
            else
                undo_restore; up || true; fail '恢复目录替换失败'
            fi
        done
        if ! up; then
            compose stop || true
            undo_restore
            up || true
            fail '恢复后健康检查失败'
        fi
        retain_restore=0
        printf '恢复完成。\n'
        ;;
    *) fail '用法：status | logs | credentials | backup | restore <归档> --yes | rollback' ;;
esac
