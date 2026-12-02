import { createServer } from 'node:http';
import { read, upstream } from './greeting-sources.mjs';
import { richPipeline } from './rich-pipeline.mjs';

const data = await read('fixtures/rich-content.json');
const template = await upstream('st-index.html');
const browserCode = 'const fixture = ' + JSON.stringify(JSON.parse(data)) + ';\n' +
    richPipeline + '\n' + await read('tests/rich-browser-page.js');
new Function(browserCode);

const extensionDir = 'extensions/private-rich-content/';
const index = `<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,">
<link rel="stylesheet" href="/extension.css"><link rel="stylesheet" href="/lab.css">
<title>富文本兼容性回归</title></head><body>
<main><h1>富文本兼容性回归</h1>
<section><h2>开场白预览</h2>
<label for="firstmessage_textarea">主开场白</label>
<textarea id="firstmessage_textarea"></textarea>
<label for="alt">备用开场白</label>
<textarea id="alt" name="alternate_greetings"></textarea>
</section>
<section><h2>原生消息模板</h2><div id="chat"></div></section>
</main>
<div hidden>${template}</div>
<script src="/dompurify.js"></script><script src="/showdown.js"></script><script src="/harness.js"></script>
<script type="module" src="/mount.js"></script>
</body></html>`;
const css = `*{box-sizing:border-box}body{margin:0;background:#f0f5f5;color:#19303a;font:16px/1.55 system-ui,sans-serif}
main{max-width:960px;margin:auto;padding:16px}section{margin:12px 0;padding:12px;background:#fff;border:1px solid #c6d9db}
label,textarea{display:block}textarea{width:100%;height:4rem}dialog{--SmartThemeBlurTintColor:#fff;--SmartThemeBodyColor:#19303a}
#chat .mes{padding:8px;border:1px solid #b7d2d2;margin:8px 0}#chat .mes>*:not(.mes_block),#chat .mes_block>*:not(.mes_text){display:none}
#chat table{border-collapse:collapse}#chat td,#chat th{padding:.2em;border:1px solid #6d8487}`;
const assets = new Map([
    ['/', ['text/html', index]], ['/lab.css', ['text/css', css]],
    ['/harness.js', ['text/javascript', browserCode]],
    ['/dompurify.js', ['text/javascript', await upstream('dompurify.js')]],
    ['/showdown.js', ['text/javascript', await upstream('showdown.js')]],
    ['/extension.css', ['text/css', await read(extensionDir + 'style.css')]],
    ['/index.js', ['text/javascript', await read(extensionDir + 'index.js')]],
    ['/preview.js', ['text/javascript', await read(extensionDir + 'preview.js')]],
    ['/mount.js', ['text/javascript', "import { onEnable } from '/index.js'; onEnable();"]],
]);

export const server = createServer((request, response) => {
    const asset = assets.get(request.url);
    if (!asset) return response.writeHead(404).end();
    response.writeHead(200, {
        'content-type': asset[0] + '; charset=utf-8',
        'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:",
        'x-content-type-options': 'nosniff',
    }).end(asset[1]);
});
if (import.meta.main) server.listen(18474, '127.0.0.1', () => console.log('http://127.0.0.1:18474'));
