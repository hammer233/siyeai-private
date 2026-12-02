import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { server } from '../scripts/rich-browser-lab.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const viewportSizes = [[390, 844], [412, 915], [768, 1024], [1440, 900]];
const screenshots = new URL('../screenshots/', import.meta.url);
await mkdir(screenshots, { recursive: true });
server.listen(0, '127.0.0.1');
await once(server, 'listening');

let browser;
const evidence = [];
try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of viewportSizes) {
        const page = await browser.newPage({ viewport: { width, height } });
        try {
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.goto('http://127.0.0.1:' + server.address().port);
            const preview = page.getByRole('button', { name: '富文本预览' });
            const modal = page.getByRole('dialog');
            await preview.first().click();
            assert.equal(await modal.locator('table').count(), 1);
            await modal.getByText('打开交接记录', { exact: true }).click();
            assert.equal(await modal.getByText('上一班已完成巡检。').isVisible(), true);
            assert.equal(await modal.evaluate(el => el.getBoundingClientRect().width <= innerWidth), true);
            await writeFile(new URL('rich-preview-' + width + 'x' + height + '.png', screenshots), await page.screenshot());
            await modal.getByRole('button', { name: '关闭' }).click();
            await preview.last().click();
            assert.equal(await modal.getByText('夜班日志').isVisible(), true);
            await modal.getByRole('button', { name: '关闭' }).click();
            assert.equal(await page.locator('#chat .mes_text table').count(), 2);
            const status = page.getByText('状态面板', { exact: true });
            await status.click();
            assert.equal(await page.getByText('待巡视', { exact: true }).isVisible(), true);
            assert.deepEqual(errors, []);
            evidence.push({ width, height, status: 'PASS' });
        } finally {
            await page.close();
        }
    }
} finally {
    await writeFile(new URL('../reports/rich-browser-results.json', import.meta.url), JSON.stringify(evidence, null, 2) + '\n');
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
}
