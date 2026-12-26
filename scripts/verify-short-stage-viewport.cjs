/** 矮屏真实浏览器验收：舞台不能比自己的 Canvas 更矮，播放控件必须可滚动到。 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Buffer } = require('node:buffer');
const path = require('node:path');
const { chromium } = require('playwright');

const cases = [
    '抛体运动 (平抛+斜抛)',
    '单摆 (简谐运动)',
    '匀速圆周运动 (向心力)',
    '光电效应 (爱因斯坦方程)',
    '伽利略斜面理想实验',
    '直流电路分析 (串并联)',
    'α 粒子散射实验'
];
async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const out = process.env.SHORT_STAGE_SCREENSHOT_DIR;
    if (out) fs.mkdirSync(out, { recursive: true });
    try {
        for (const [width, height] of [
            [320, 640],
            [390, 844],
            [1366, 768],
            [1440, 900]
        ]) {
            const page = await browser.newPage({ viewport: { width, height } });
            const cdp = await page.context().newCDPSession(page);
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.goto(process.env.BASE_URL || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
            const viewport = page.locator('.stage-viewport');
            const canvas = viewport.locator('canvas').first();
            const short = width <= 820 && height <= 720;
            async function check(minHeight) {
                const state = await viewport.evaluate(el => {
                    const c = el.querySelector('canvas');
                    const room = el.closest('.classroom-stage');
                    const stageRect = el.getBoundingClientRect();
                    const canvasRect = c.getBoundingClientRect();
                    return {
                        canvasHeight: canvasRect.height,
                        stageHeight: el.clientHeight,
                        stageBottom: stageRect.bottom,
                        canvasBottom: canvasRect.bottom,
                        scrollHeight: room.scrollHeight,
                        clientHeight: room.clientHeight,
                        overflow: el.ownerDocument.defaultView.getComputedStyle(room).overflowY,
                        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
                    };
                });
                assert(state.stageHeight + 2 >= state.canvasHeight, `舞台裁掉 Canvas：${JSON.stringify(state)}`);
                assert(state.canvasBottom <= state.stageBottom + 2, `画布底部被裁：${JSON.stringify(state)}`);
                assert(state.pageOverflow <= 2, `页面横向溢出：${JSON.stringify(state)}`);
                if (short) {
                    assert(state.stageHeight >= minHeight, `矮屏舞台过小：${JSON.stringify(state)}`);
                    assert(state.scrollHeight > state.clientHeight && state.overflow === 'auto', '中间栏不可滚动');
                }
            }
            async function screenshot(file) {
                if (!out) return;
                await viewport.scrollIntoViewIfNeeded();
                const result = await cdp.send('Page.captureScreenshot', {
                    format: 'jpeg',
                    quality: 70,
                    fromSurface: true
                });
                fs.writeFileSync(path.join(out, file), Buffer.from(result.data, 'base64'));
            }
            for (const [i, name] of cases.entries()) {
                if (
                    width <= 820 &&
                    (await page.locator('.directory-drawer-trigger').getAttribute('aria-expanded')) !== 'true'
                ) {
                    await page.getByRole('button', { name: '实验目录', exact: true }).click();
                }
                await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
                await page.locator('.directory-scene').evaluateAll((els, target) => {
                    const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
                    if (!el) throw Error(target);
                    el.click();
                }, name);
                await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
                const three = page.getByRole('button', { name: /3D 器材/ });
                if (!(await three.getAttribute('class')).includes('btn-primary')) await three.click();
                await canvas.waitFor();
                await page.locator('.equipment-loading').waitFor({ state: 'hidden' });
                await page.waitForTimeout(100);
                await check(338);
                if (
                    width <= 480 &&
                    height > 520 &&
                    height <= 720 &&
                    (name.startsWith('抛体运动') || name.startsWith('单摆'))
                ) {
                    const dock = page.locator('.pendulum-readout-dock .pendulum-stage-readout-panel');
                    await dock.waitFor();
                    const [readoutRect, stageRect] = await Promise.all([dock.boundingBox(), viewport.boundingBox()]);
                    assert(
                        readoutRect && stageRect && readoutRect.y >= stageRect.y + stageRect.height - 2,
                        '读数仍遮盖3D器材'
                    );
                }
                await screenshot(`${width}-${i}-3d.jpg`);
                if (short) {
                    const bar = page.locator('.playback-controls input[type=range]');
                    await bar.scrollIntoViewIfNeeded();
                    const rect = await bar.boundingBox();
                    assert(rect && rect.y >= 0 && rect.y + rect.height <= height + 1, '播放进度条不可达');
                    const max = Number(await bar.getAttribute('max'));
                    await bar.fill(String(max / 2));
                    assert(Math.abs(Number(await bar.inputValue()) - max / 2) < 0.005);
                    await page.locator('.playback-controls button[title="重置"]').click();
                }
                // 矮屏合上与打开数据抽屉均不能隐藏画布。
                if (short) {
                    await page.getByRole('button', { name: '数据/图像', exact: true }).click();
                    await page.locator('.classroom-data-drawer').waitFor();
                    await check(338);
                    await page.getByRole('button', { name: '收起数据抽屉' }).click();
                }
                const two = page.getByRole('button', { name: /2D 板书/ });
                await two.click();
                await canvas.waitFor();
                await page.waitForTimeout(100);
                // 桌面/高屏原有 2D 板书固定高度策略不变；本探针聚焦矮屏。
                if (short) await check(298);
                await screenshot(`${width}-${i}-2d.jpg`);
                console.log(`${width}×${height} ${name} PASS`);
            }
            assert.deepEqual(errors, []);
            await page.close();
        }
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
