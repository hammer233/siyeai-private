import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Script, createContext } from 'node:vm';
import { pipeline, read, upstream } from '../scripts/greeting-sources.mjs';
import { server } from '../scripts/greeting-lab.mjs';

const cards = JSON.parse(await read('fixtures/greetings.json'));
const sandbox = createContext({ console, cards });
new Script(await upstream('showdown.js')).runInContext(sandbox);
new Script(pipeline).runInContext(sandbox);
const result = new Script(`
    const sanitizerCalls = [];
    // Node has no native browser DOM. Record the sanitizer's input for
    // these checks, and leave DOMPurify to the browser harness.
    const DOMPurify = { sanitize(html, config) {
        sanitizerCalls.push({ html, config });
        return html;
    }};
    addShowdownPatch(showdown);
    reloadMarkdownProcessor();

    const [card, fallback] = cards;
    const serialized = JSON.stringify(card);
    characters = [{ first_mes: card.data.first_mes, data: card.data }];
    name2 = card.data.name;
    const opener = getFirstMessage();
    chat = [opener];
    const mainHtml = getMessageTextHTML(opener, { messageId: 0 });
    const openingSanitizer = sanitizerCalls.at(-1);
    const fresh = getFirstMessage();
    const [primary, alt, fenced] = fresh.swipes;
    const renderSwipe = (text, index) => {
        const selected = { ...fresh, mes: text, swipe_id: index };
        chat = [selected];
        return getMessageTextHTML(selected, { messageId: 0 });
    };
    const alternateHtml = renderSwipe(alt, 1);
    const fencedHtml = renderSwipe(fenced, 2);

    const details = new CharacterDetailsModal();
    const cardValues = normalizeCharacterCard(card);
    const detailsHtml = details.renderCharacterDetails(cardValues);
    const previewPrimary = details.section('First message', cardValues.firstMessage);
    characters = [{ first_mes: fallback.data.first_mes, data: fallback.data }];
    const fallbackMessage = getFirstMessage();
    chat = [fallbackMessage];
    const fallbackHtml = getMessageTextHTML(fallbackMessage, { messageId: 0 });
    ({
        cardUnchanged: serialized === JSON.stringify(card),
        openerRaw: primary, mainHtml, alternateHtml, fencedHtml, detailsHtml,
        previewPrimary, fallbackMessage, fallbackHtml, openingSanitizer,
    });
`).runInContext(sandbox);

test('card fields survive normalization, rendering, and preview generation', () => {
    assert.equal(result.cardUnchanged, true);
    assert.equal(result.openerRaw, cards[0].data.first_mes);
});

test('native formatter expands a synthetic user macro at message zero', () => {
    assert.match(result.mainHtml, /欢迎，旅人/);
    assert.doesNotMatch(result.mainHtml, /\{\{user\}\}/);
});

test('native formatter requests a display-stage Regex transform', () => {
    assert.match(result.mainHtml, /显示阶段已替换/);
    assert.doesNotMatch(result.mainHtml, /\[RENDER-MARKER\]/);
});

test('native Markdown produces strong text and HTML reaches the sanitizer', () => {
    assert.match(result.mainHtml, /<strong>这里是灯塔。<\/strong>/);
    assert.match(result.openingSanitizer.html, /<details class="greeting-panel">/);
    assert.match(result.openingSanitizer.html, /<summary>展开状态栏<\/summary>/);
    assert.equal(result.openingSanitizer.config.MESSAGE_SANITIZE, true);
});

test('NastyTavern primary card preview displays source text', () => {
    assert.match(result.previewPrimary, /&lt;details class=&quot;greeting-panel&quot;&gt;/);
    assert.match(result.previewPrimary, /\*\*这里是灯塔。\*\*/);
    assert.match(result.previewPrimary, /\{\{user\}\}/);
    assert.doesNotMatch(result.previewPrimary, /<details class="greeting-panel">/);
});

test('NastyTavern alternate card preview escapes the alternate HTML', () => {
    assert.match(result.detailsHtml, /&lt;details class=&quot;alternate-panel&quot;&gt;/);
    assert.doesNotMatch(result.detailsHtml, /<details class="alternate-panel">/);
});

test('native alternate greeting remains rich markup before sanitization', () => {
    assert.match(result.alternateHtml, /<strong>夜班开场白<\/strong>/);
    assert.match(result.alternateHtml, /<details class="alternate-panel">/);
});

test('fenced HTML in a greeting is intentionally displayed as code', () => {
    assert.match(result.fencedHtml, /<pre><code[^>]*>[^]*&lt;details&gt;/);
    assert.doesNotMatch(result.fencedHtml, /<details>/);
});

test('native opening creation falls back to the first alternate', () => {
    assert.equal(result.fallbackMessage.swipe_id, 0);
    assert.equal(result.fallbackMessage.swipes.length, 1);
    assert.match(result.fallbackHtml, /<summary>备用开场白<\/summary>/);
});

test('isolated HTTP entry point, fixture, and composed browser script load', async (context) => {
    server.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    context.after(() => new Promise(resolve => server.close(resolve)));
    const base = 'http://127.0.0.1:' + server.address().port;
    const request = (url) => import('node:http').then(({ get }) => new Promise((resolve, reject) => {
        get(url, response => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', chunk => { body += chunk; });
            response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }));
            response.on('error', reject);
        }).on('error', reject);
    }));
    const [page, fixture, code, unavailable] = await Promise.all([
        request(base), request(base + '/fixtures.json'), request(base + '/harness.js'), request(base + '/unknown'),
    ]);
    assert.equal(page.status, 200);
    assert.match(page.body, /开场白渲染对照/);
    assert.match(page.headers['content-security-policy'], /default-src 'none'/);
    assert.deepEqual(JSON.parse(fixture.body), cards);
    assert.doesNotThrow(() => new Script(code.body));
    assert.equal(unavailable.status, 404);
});
