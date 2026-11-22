# Gemini Private VPS

本仓库保存针对 Lappercn/gemini-pro 提交 `2ce445c1e1760eaf73b713822f8c554318a0a3e3` 的私有部署改造。安装时从 GitHub 获取该固定提交，构建网关、Vue 面板和队列。浏览器后端使用普通沙箱 Chrome，每次请求独立启动和释放浏览器。遇到上游验证即返回错误。没有接入第三方打码服务。部署包默认供单人或少量可信客户端使用。

## 安装到 Ubuntu 24.04 amd64

VPS 需要能访问 GitHub、Ubuntu 软件源、PyPI。真实模式需要能访问 Google，并支持 Chrome 沙箱。已授权本私有仓库的 SSH 密钥可直接克隆。

```bash
git clone git@github.com:hammer233/gemini-private-vps.git && cd gemini-private-vps && sudo bash install.sh --browser
```

仅验证面板、权限和接口时，把 `--browser` 换成 `--mock`。也可以登录 GitHub 下载此仓库 ZIP，将解压目录上传到 VPS，然后在目录内运行同一条安装脚本。浏览器模式会在缺少 Chrome 时从 Google 下载 amd64 安装包。服务默认在 `127.0.0.1:18081` 监听。占用此端口或已有同名部署时，安装会停止。浏览器启动前会以实际服务身份验证沙箱。Ubuntu 安全策略若拒绝 Chrome 启动，查看日志，保留沙箱。

## 从 Windows 使用

在 PowerShell 运行下列命令并保持窗口打开，把 user@VPS_IP 换成 SSH 目标，有专用密钥时加上 `-i 密钥路径`。

```powershell
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:18081:127.0.0.1:18081 user@VPS_IP
```

控制台打开 `http://127.0.0.1:18081/`。兼容 OpenAI Chat Completions 的客户端填 `http://127.0.0.1:18081/v1`，模型填 `google-ai-mode`。用下面的命令在自己的 VPS 终端查看客户端密钥，管理员密钥仅用于管理面板。

```bash
sudo awk -F: '/^USERS=/{print $2}' /etc/gemini-private.env
sudo sed -n 's/^API_KEY=//p' /etc/gemini-private.env
```

密钥目录默认仅服务身份可读。面板会在浏览器标签页会话中保存登录密钥。面板生成的租户密钥在服务目录的 settings.json 中明文保存，备份该目录时应按凭据保护。新增租户或轮换密钥后，以面板显示的租户密钥为准。提示词会交给 Google Search。短提示词可能出现在 Google 搜索 URL 中。网关默认关闭本地问题预览。

## 验收与运行维护

```bash
sudo systemctl status gemini-private --no-pager
sudo journalctl -u gemini-private -n 40 --no-pager
sudo python3 /opt/gemini-private/smoke.py /etc/gemini-private.env
```

Mock 验收检查匿名访问、管理员和租户权限、模型列表以及聊天回包。浏览器模式另在服务启动前验证本机沙箱；最终上游可用性需在客户端发送一条普通问题确认。页面改版、服务地区和验证码会影响成功率。真实模式不保留跨请求的上游浏览器会话，依赖聊天客户端随请求发送所需历史。

服务限用 1 个 worker（初始值），内存上限 1200M。当前部署固定上游提交，Python 依赖根据安装时可用的二进制包解析，实际版本记录在 /opt/gemini-private/installed-versions.txt。更换版本前备份 /etc/gemini-private.env 及 /var/lib/gemini-private。

在已安装 Chrome 的机器上，可用 `sudoedit /etc/gemini-private.env` 切换 BACKEND，随后执行 `sudo systemctl restart gemini-private` 和上述验收命令。面板内的后端切换受到限制。启用普通用户命名空间及沙箱的兼容性以服务预检为准。

安装失败时脚本会清理本次创建的程序、配置和单元；系统包与服务状态目录可能保留。确认失败现场后，可把属于此次失败的 /var/lib/gemini-private 重命名为备份，再重试。若已有正在使用的配置，请先备份并排查；安装器不覆盖已有部署。

