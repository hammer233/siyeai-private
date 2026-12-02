# 富文本显示专项记录

2026-12-02。验证基准为 SillyTavern 1.19.1，commit `82b64a45c34facbc98ff4b9f33c067d3ccab6a17`。NastyTavern UI 对照代码固定在 0.1.14 revision 115，commit `ff6e36bdf3090dafa5b5ccc7e8d7c769af19f15c`。

## 验收内容

| 项目 | 状态 | 本轮实测 |
|---|---|---|
| 主开场白 Markdown 表格、粗体与 HTML 折叠块 | PASS | 原生开场白生成及 Showdown 转换输出语义化 HTML，进入净化阶段 |
| 备用开场白 HTML 表格 | PASS | 输出保留表题、表头 scope、颜色和加粗的 HTML |
| 围栏 HTML | PASS | 原生转成代码节点，标签供阅读 |
| 后续回复标题、表格、折叠块 | PASS | 本地 Mock 普通响应与 SSE 重组得到相同文本，原生格式化输出富文本 |
| 显示正则状态栏 | PASS | 采用上游 Regex 匹配及替换函数，把标记转为折叠状态栏，原始消息文本保留 |
| 角色编辑器预览 | PASS | 单元测试验证按钮挂载、动态备用字段、禁用清理、原生格式化调用及数据完整性 |
| 真实 DOMPurify 输出、样式布局与手机触控 | NOT TESTED | 执行环境缺少本地 Chromium 二进制，浏览器夹具和四规格断言已写入 |
| 真实 SillyTavern 模型请求、预设导入与流式聊天界面 | NOT TESTED | Mock 请求由测试直接发送，响应经合成宿主接入原生格式化函数 |
| NastyTavern 整站、旧对话、用户故障卡、可信脚本状态栏 | NOT TESTED | 缺少整站运行环境与代表性故障样本 |

终端一共运行 18 项测试，其中 10 项来自上一轮开场白回归。普通回复和 SSE 由真实回环 HTTP 请求取得。终端使用净化测试替身观察原生净化调用点，测试通过对应净化前的渲染结果。浏览器夹具使用真实 DOMPurify 3.4.2。

扩展的预览使用影子 DOM 容纳原生输出，将卡片预览样式限制在弹窗。聊天沿用酒馆原生消息节点和事件。预览阶段使用消息 ID -1，并只主动展开 `{{char}}` 和 `{{user}}`。带真实消息 ID、深度或会话状态的扩展逻辑需在聊天场景验收。

验收材料全部为合成样本。真实卡下一轮分别覆盖开场白和后续回复，并记录异常是空白、结构丢失、源码外露还是样式错位。

## 代码位置

- [SillyTavern 开场白生成](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L7710)
- [SillyTavern Markdown、Regex 和净化](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L1800)
- [SillyTavern 原生客户端上下文](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/scripts/st-context.js#L200)
- [NastyTavern 角色详情原文预览](https://github.com/AnNastyLoneGirl/NastyTavern-UI/blob/ff6e36bdf3090dafa5b5ccc7e8d7c769af19f15c/src/character-details.js#L141)
