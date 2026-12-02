import { createServer } from 'node:http';
import { pipeline, read, upstream } from './greeting-sources.mjs';

const test = await read('tests/browser-harness.js');
const js = [pipeline, test].join('\n\n');
new Function(js);
const nativeMarkup = await upstream('st-index.html');
const nativeCss = (await upstream('st-style.css')).replace(/^@import[^;]*;/gm, '');
const nastyCss = await upstream('nasty-style.css');

const shell = `<!doctype html><html lang="zh-CN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>开场白浏览器回归 · SillyTavern</title>
<link rel="icon" href="data:,"><link rel="stylesheet" href="/native.css">
<link rel="stylesheet" href="/nasty.css"><link rel="stylesheet" href="/harness.css"></head>
<body><header class="lab-header"><p>角色卡兼容性测试</p><h1>开场白渲染对照</h1>
<div class="lab-meta"><span id="size"></span><span id="check-count">正在执行</span></div></header>
<main class="lab-grid">
<section class="lab-panel"><h2 id="variant">聊天消息</h2>
<div class="lab-chat"><div id="chat"></div></div></section>
<section class="lab-panel"><h2>角色详情 · 原文预览</h2><p class="lab-caption">同一张合成卡的主开场白与备用开场白</p>
<div id="detail-preview"></div></section></main>
<details class="lab-diagnostics"><summary>检查结果</summary><pre id="summary"></pre></details>
<div hidden>${nativeMarkup}</div>
<script src="/dompurify.js"></script><script src="/showdown.js"></script><script src="/harness.js"></script></body></html>`;

const harnessCss = `
:root{color-scheme:light;--SmartThemeBodyColor:#1d2d39;--SmartThemeEmColor:#315869;--SmartThemeQuoteColor:#315869;--SmartThemeBotMesBlurTintColor:#f6f9fb;--SmartThemeUserMesBlurTintColor:#f6f9fb;--SmartThemeBlurTintColor:#fff;--SmartThemeBorderColor:#cddbe1;--fontScale:1;--font-size:17px;--mainFontSize:17px;--nt-text:#243944;--nt-muted:#536973}
html,body.mt-enabled,body{height:auto;min-height:100%;overflow:auto;background:#eaf1f4;color:#172f3c;font-family:system-ui,"Noto Sans CJK SC",sans-serif}
body{padding:24px;display:block;position:static}
.lab-header,.lab-grid,.lab-diagnostics{max-width:1110px;margin-inline:auto}
.lab-header{margin-bottom:18px}.lab-header p{margin:0 0 3px;color:#346d77;font-size:14px;font-weight:700}.lab-header h1{font-size:clamp(26px,5vw,42px);line-height:1.15;margin:0 0 12px;letter-spacing:-.025em}
.lab-meta{display:flex;gap:10px;flex-wrap:wrap}.lab-meta span{border-radius:4px;background:#d7e7ed;padding:4px 10px;font-size:13px}
.lab-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}.lab-panel{min-width:0;padding:16px;background:#fff;border:1px solid #bdcfd6;border-radius:12px}
.lab-panel h2{font-size:18px;margin:0 0 10px}.lab-caption{margin:0 0 12px;color:#516b75;font-size:13px}.lab-chat{min-width:0}
.lab-panel #chat{position:relative;display:flex;flex-direction:column;width:100%;height:auto;max-height:none;inset:auto;min-width:0;overflow:visible;margin:0;padding:0;color:#172f3c}
.lab-panel #chat .mes{min-width:0;background:#f1f7f8;border:1px solid #cdd9de;box-sizing:border-box;color:#172f3c;min-height:72px}
.lab-panel #chat .mes_text{color:#182f3a;font-size:16px;line-height:1.55}.lab-panel #chat .mes_text details{margin-top:12px}
.lab-panel summary{cursor:pointer;line-height:1.4}.lab-panel #detail-preview{position:static;display:flex;flex-direction:column;gap:7px;color:#172f3c;min-width:0;overflow-wrap:anywhere}
.lab-panel #detail-preview .nt-resource-info-text{white-space:pre-wrap;overflow-wrap:anywhere;color:#273e4a;line-height:1.45;font-size:14px}
.lab-panel #detail-preview .nt-resource-info-section-body{padding:8px}.lab-panel #detail-preview details{min-width:0}
.lab-diagnostics{margin-top:16px;font-size:13px}.lab-diagnostics pre{white-space:pre-wrap;overflow-wrap:anywhere}
@media(max-width:720px){body{padding:12px}.lab-grid{grid-template-columns:minmax(0,1fr);gap:12px}.lab-panel{padding:12px}}
`;

const assets = new Map([
    ['/', ['text/html', shell]], ['/native.css', ['text/css', nativeCss]],
    ['/nasty.css', ['text/css', nastyCss]], ['/harness.css', ['text/css', harnessCss]],
    ['/harness.js', ['text/javascript', js]], ['/dompurify.js', ['text/javascript', await upstream('dompurify.js')]],
    ['/showdown.js', ['text/javascript', await upstream('showdown.js')]],
    ['/fixtures.json', ['application/json', await read('fixtures/greetings.json')]],
]);
export const server = createServer((request, response) => {
    const asset = assets.get(request.url?.split('?')[0]);
    if (!asset) {
        response.writeHead(404).end();
        return;
    }
    response.writeHead(200, {
        'Content-Type': asset[0] + '; charset=utf-8',
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'self'",
        'X-Content-Type-Options': 'nosniff',
    }).end(asset[1]);
});
const port = Number(process.env.GREETING_LAB_PORT || '18473');
if (import.meta.main) {
    server.listen(port, '127.0.0.1', () => console.log('Greeting lab listening on http://127.0.0.1:' + port));
}
