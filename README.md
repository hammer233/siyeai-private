# SillyTavern Private Edition

候选版基于固定的 SillyTavern 1.19.1 官方镜像，内置「开场白富文本预览」扩展。预览调用原生渲染函数，覆盖主开场白和备用开场白。真实聊天继续使用原生渲染、预设、世界书和扩展。

现代化角色广场、NastyTavern 与 Pyre 全站对照、真实角色卡和手机端兼容性仍在研发验收范围内。

## 在 VPS 安装

需要 Docker Engine、Docker Compose v2 和 Bash。使用有 Docker 权限的账户执行。下方命令从公开仓库解析当前主分支的提交，再下载和运行该提交的安装器。

```bash
ST_REV="$(git ls-remote https://github.com/hammer233/siyeai-private.git refs/heads/main | cut -f1)" &&
ST_INSTALLER="$(mktemp)" &&
curl -fsSLo "$ST_INSTALLER" "https://raw.githubusercontent.com/hammer233/siyeai-private/$ST_REV/deploy/install.sh" &&
bash "$ST_INSTALLER" --ref "$ST_REV"
```

默认目录为 `/opt/sillytavern-private-edition`，默认入口为 VPS 的 `127.0.0.1:18000`。部署成功后终端会输出查看密码的命令。账号是 `tavern`。可从电脑使用 SSH 转发：

```bash
ssh -N -L 18000:127.0.0.1:18000 YOUR_USER@YOUR_VPS
```

然后在电脑浏览器访问 `http://127.0.0.1:18000/`。在角色编辑器的开场白文本框下方可打开富文本预览。模型 API 地址和密钥通过酒馆配置。

域名访问先设置 DNS，并确认 VPS 的 80 和 443 端口可用。首次执行安装器时使用 `ST_DOMAIN=tavern.example.com bash "$ST_INSTALLER" --ref "$ST_REV"`，Caddy 会接管域名 HTTPS。自定义本机端口使用 `ST_PORT`。普通用户可加 `--dir /home/your-user/sillytavern`。

## 维护

```bash
ST_HOME=/opt/sillytavern-private-edition
ST_CONTROL="$ST_HOME/releases/$(cat "$ST_HOME/current")/deploy/control.sh"
bash "$ST_CONTROL" --dir "$ST_HOME" status
bash "$ST_CONTROL" --dir "$ST_HOME" backup
bash "$ST_CONTROL" --dir "$ST_HOME" rollback
bash "$ST_CONTROL" --dir "$ST_HOME" restore /absolute/path/to/backup.tar.gz --yes
```

备份和恢复期间会暂停酒馆。归档含配置、聊天、角色、扩展数据与模型密钥，文件权限为 0600。恢复需要 Python 3.12+。升级使用目标完整 SHA 重新运行安装器。脚本在健康检查成功后更新当前版本记录。启用 HTTPS 时，Caddy 证书持久保存于运行目录，由证书服务续签。

## 验证

终端回归使用 Node.js 24。将 SillyTavern 和 NastyTavern UI 分别检出到 [固定提交](docs/technical-evaluation.md)。按 SillyTavern 锁文件安装依赖，然后执行：

```bash
node scripts/prepare-greeting-sources.mjs /path/to/SillyTavern /path/to/NastyTavern-UI
node --test tests/*.test.mjs
bash tests/deploy-smoke.sh
```

[角色卡渲染记录](docs/character-rendering-compatibility.md) · [兼容矩阵](reports/compatibility-matrix.csv) · [模型请求记录](reports/prompt-comparison.md)
