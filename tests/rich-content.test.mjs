import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { test } from 'node:test';
import { Script, createContext } from 'node:vm';
import * as extension from '../extensions/private-rich-content/index.js';
import { createPreviewMarkup } from '../extensions/private-rich-content/preview.js';
import { read, upstream } from '../scripts/greeting-sources.mjs';
import { createRichMock } from '../scripts/rich-mock.mjs';
import { richPipeline } from '../scripts/rich-pipeline.mjs';

const fixture = JSON.parse(await read('fixtures/rich-content.json'));
const manifest = JSON.parse(await read('extensions/private-rich-content/manifest.json'));
const realm = createContext({ console, fixture });
new Script(await upstream('showdown.js')).runInContext(realm);
new Script(richPipeline).runInContext(realm);
const host = new Script(`
    // Inspect the native formatter output at its sanitizer boundary without a browser DOM.
    const sanitizedInputs = [];
    const DOMPurify = { sanitize(html, options) {
        if (options.MESSAGE_SANITIZE) sanitizedInputs.push(html);
        return html;
    }};
    addShowdownPatch(showdown);
    reloadMarkdownProcessor();
    const character = { ...fixture.card.data, data: fixture.card.data };
    characters = [character];
    name2 = fixture.card.data.name;
    ({
        getContext: () => ({ name1: '旅人', characters, characterId: this_chid, messageFormatting }),
        getChat: () => chat,
        capturedHtml: () => sanitizedInputs.at(-1),
        getOpening() {
            const opening = getFirstMessage();
            chat = [opening];
            return opening;
        },
        render(message, messageId) {
            chat[messageId] = message;
            return getMessageTextHTML(message, { messageId });
        },
    });
`).runInContext(realm);
const message = text => ({ name: '林灯', mes: text, is_user: false, is_system: false, extra: {} });

test('extension manifest declares reachable activate, enable and disable handlers', () => {
    for (const name of Object.values(manifest.hooks)) {
        assert.equal(typeof extension[name], 'function');
    }
    assert.equal(manifest.minimum_client_version, '1.19.1');
});

test('main greeting reaches sanitization as semantic Markdown table and expandable HTML', () => {
    const html = host.render(host.getOpening(), 0);
    assert.match(html, /<table>[\s\S]*<thead>[\s\S]*<th[^>]*>项目<\/th>/);
    assert.match(html, /<td[^>]*>灯塔<\/td>/);
    assert.match(html, /<strong>值班状态<\/strong>/);
    assert.match(html, /<details><summary>打开交接记录<\/summary>/);
    assert.equal(host.capturedHtml(), html);
});

test('alternate greeting preserves table caption, scope, and inline style before sanitization', () => {
    const opening = host.getOpening();
    const html = host.render({ ...opening, mes: opening.swipes[1], swipe_id: 1 }, 0);
    assert.match(html, /<table><caption>夜班日志<\/caption><thead>/);
    assert.match(html, /<th scope="col">时间<\/th>/);
    assert.match(html, /<span style="color: teal;"><strong>巡检完成<\/strong>/);
});

test('fenced HTML remains a code sample', () => {
    const opening = host.getOpening();
    const html = host.render({ ...opening, mes: opening.swipes[2], swipe_id: 2 }, 0);
    assert.match(html, /<pre><code[^>]*>[\s\S]*&lt;table&gt;/);
    assert.doesNotMatch(html, /<table>/);
});

test('preview uses native formatting without rewriting chat or card content', () => {
    host.getOpening();
    const previousChat = JSON.stringify(host.getChat());
    const previousCard = JSON.stringify(fixture.card);
    const html = createPreviewMarkup(host.getContext(), fixture.card.data.first_mes);
    assert.match(html, /欢迎，旅人。/);
    assert.match(html, /<table>/);
    assert.match(html, /<details>/);
    assert.equal(JSON.stringify(host.getChat()), previousChat);
    assert.equal(JSON.stringify(fixture.card), previousCard);
});

test('preview delegates to native renderer at ID -1 and leaves other macros literal', () => {
    const calls = [];
    const source = '**{{CHAR}}** {{user}} {{customMacro}}';
    const markup = createPreviewMarkup({
        characters: [{ name: '林灯' }], characterId: 0, name1: '旅人',
        messageFormatting(...args) { calls.push(args); return '<strong>林灯</strong>'; },
    }, source);
    assert.equal(markup, '<strong>林灯</strong>');
    assert.deepEqual(calls, [['**林灯** 旅人 {{customMacro}}', '林灯', false, false, -1]]);
    assert.throws(() => createPreviewMarkup(null, source), /unavailable/);
    assert.throws(() => createPreviewMarkup({ messageFormatting() { return null; } }, source), /invalid/);
});

function send(origin, body) {
    return new Promise((resolve, reject) => {
        const connection = request(origin + '/v1/chat/completions', {
            method: 'POST', headers: { 'content-type': 'application/json' },
        }, response => {
            let text = '';
            response.setEncoding('utf8');
            response.on('data', chunk => { text += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, type: response.headers['content-type'], text }));
            response.on('error', reject);
        });
        connection.on('error', reject);
        connection.end(JSON.stringify(body));
    });
}

test('fixture preset leads to a rich mock completion and equivalent streaming payload', async context => {
    const requests = [];
    const server = createRichMock({ formattedReply: fixture.modelReply, capture: item => requests.push(item) });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    context.after(() => new Promise(resolve => server.close(resolve)));
    const endpoint = 'http://127.0.0.1:' + server.address().port;
    const messages = fixture.preset.prompts.map(({ role, content }) => ({ role, content }));
    messages.push({ role: 'user', content: '请汇报当前状态。' });
    const body = { model: 'rich-content-fixture', messages };
    const plain = await send(endpoint, { ...body, messages: [messages.at(-1)] });
    const ordinary = await send(endpoint, body);
    const streaming = await send(endpoint, { ...body, stream: true });
    assert.deepEqual([plain.status, ordinary.status, streaming.status], [200, 200, 200]);
    assert.match(streaming.type, /^text\/event-stream/);
    assert.match(streaming.text, /data: \[DONE\]\n\n$/);
    const frames = streaming.text.trimEnd().split('\n\n').slice(0, -1)
        .map(line => JSON.parse(line.slice(6)));
    const stitched = frames.map(frame => frame.choices[0].delta.content ?? '').join('');
    const reply = JSON.parse(ordinary.text).choices[0].message.content;
    assert.equal(reply, fixture.modelReply);
    assert.equal(stitched, reply);
    assert.equal(JSON.parse(plain.text).choices[0].message.content, '值班状态正常。');
    assert.deepEqual(requests, [
        { roles: ['user'], hasPreset: false, stream: false },
        { roles: ['system', 'user'], hasPreset: true, stream: false },
        { roles: ['system', 'user'], hasPreset: true, stream: true },
    ]);

    host.getOpening();
    const later = message(reply);
    const html = host.render(later, 1);
    assert.match(html, /<h2[^>]*>下一班交接<\/h2>/);
    assert.match(html, /<table>[\s\S]*信号灯/);
    assert.match(html, /<details><summary>展开值班日志<\/summary>/);
    assert.match(html, /<details class="status-card"><summary>状态面板<\/summary><p>待巡视<\/p>/);
    assert.equal(later.mes, fixture.modelReply, 'display-only Regex must preserve stored text');
    assert.doesNotMatch(html, /\[状态\]/);
});
