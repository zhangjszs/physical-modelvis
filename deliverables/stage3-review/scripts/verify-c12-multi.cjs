/**
 * C12 附加：多场景 2D 板书导出（含单摆 canvas-wrapper 修饰类、宽幅板书）
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/delta/out/c12-multi';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const record = (id, name, ok, detail = '') => {
    results.push({ id, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} · ${name}${detail ? ` — ${detail}` : ''}`);
};

async function openScene(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForTimeout(300);
    }
    const search = page.locator('.directory-search-input').first();
    await search.waitFor({ timeout: 15000 });
    await search.fill(name);
    await page.waitForTimeout(400);
    await page.evaluate(target => {
        const hit = [...document.querySelectorAll('.directory-scene')].find(el => {
            const r = el.getBoundingClientRect();
            return (el.textContent ?? '').trim().startsWith(target) && r.width > 0 && r.height > 0;
        });
        if (!hit) throw new Error(`找不到可见场景：${target}`);
        hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, name);
    await page.waitForTimeout(700);
    await search.fill('').catch(() => undefined);
}

const pngSize = file => {
    const buf = fs.readFileSync(file);
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), sig: buf.subarray(0, 8).toString('hex') };
};

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('.app', { timeout: 30000 });
    await page.waitForTimeout(700);

    for (const name of (process.env.SCENES ?? '单摆,全息照相,α 粒子散射实验').split(',')) {
        await openScene(page, name);
        const is2d = await page.evaluate(() => document.querySelector('.stage-viewport')?.dataset.renderMode ?? null);
        if (is2d !== '2d') {
            const btn = page.locator('.stage-actions .btn', { hasText: '2D 板书' }).first();
            if (await btn.count()) {
                await btn.click();
                await page.waitForTimeout(900);
            }
        }
        await page.locator('.stage-actions .btn', { hasText: '数据/图像' }).first().click();
        await page.waitForSelector('.classroom-data-drawer-wrapper', { timeout: 15000 });
        await page.locator('.data-drawer-tab', { hasText: '分析工具' }).click();
        await page.waitForSelector('.analysis-workbench .analysis-cards', { timeout: 20000 });
        await page.waitForTimeout(500);
        const board = await page.evaluate(() => {
            const c = document.querySelector('.stage-viewport .canvas-wrapper canvas');
            return c ? { w: c.width, h: c.height } : null;
        });
        const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 20000 }),
            page.locator('.analysis-actions .btn', { hasText: '导出截图' }).click()
        ]);
        const file = path.join(OUT, download.suggestedFilename());
        await download.saveAs(file);
        const size = pngSize(file);
        const note = await page.locator('.analysis-note').innerText().catch(() => '');
        record(
            'C12-multi',
            `${name} 2D 导出`,
            download.suggestedFilename().endsWith('_board.png') && size.sig === '89504e470d0a1a0a' && board && size.w === board.w && size.h === board.h,
            `${download.suggestedFilename()} ${size.w}×${size.h} · 板画布 ${board ? `${board.w}×${board.h}` : '未取到'} · 「${note}」`
        );
        await page.locator('.stage-actions .btn', { hasText: '收起数据' }).first().click().catch(() => undefined);
        await page.waitForTimeout(300);
    }
    await browser.close();
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ results }, null, 2));
    process.exit(results.every(r => r.ok) ? 0 : 1);
})();
