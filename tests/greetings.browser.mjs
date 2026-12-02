import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { server } from '../scripts/greeting-lab.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const widths = [[390, 844], [412, 915], [768, 1024], [1440, 900]];
const screenshots = new URL('../screenshots/', import.meta.url);
await mkdir(screenshots, { recursive: true });

server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
const evidence = [];
let browser;
try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of widths) {
        const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
        try {
            const consoleErrors = [];
            const pageErrors = [];
            const failedRequests = [];
            page.on('console', message => {
                if (message.type() === 'error') consoleErrors.push(message.text());
            });
            page.on('pageerror', error => pageErrors.push(error.message));
            page.on('requestfailed', request => failedRequests.push({ url: request.url(), reason: request.failure()?.errorText }));
            for (const mode of ['a', 'b']) {
                consoleErrors.length = pageErrors.length = failedRequests.length = 0;
                await page.goto(origin + '/?mode=' + mode, { waitUntil: 'load' });
                await page.locator('#summary[data-ready]').waitFor({ state: 'attached' });
                const result = JSON.parse(await page.locator('#summary').textContent());
                const screenshot = new URL(mode + '-' + width + 'x' + height + '.png', screenshots);
                await writeFile(screenshot, await page.screenshot({ fullPage: true }));
                evidence.push({ mode, width, height, result, consoleErrors: [...consoleErrors], pageErrors: [...pageErrors], failedRequests: [...failedRequests] });
            }
        } finally {
            await page.close();
        }
    }
    assert.equal(evidence.length, widths.length * 2);
    for (const { result, mode, width, height, pageErrors } of evidence) {
        const label = mode + ' ' + width + 'x' + height;
        assert.equal(result.error, undefined, label);
        assert.deepEqual(pageErrors, [], label);
        assert.deepEqual([result.width, result.height], [width, height], label);
        assert.equal(result.variant, mode, label);
        assert.equal(Object.keys(result.checks).length, 17, label);
        assert.deepEqual(Object.entries(result.checks).filter(([, passed]) => !passed), [], label);
    }
} finally {
    await writeFile(new URL('../reports/greeting-browser.json', import.meta.url), JSON.stringify(evidence, null, 2) + '\n');
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
}
