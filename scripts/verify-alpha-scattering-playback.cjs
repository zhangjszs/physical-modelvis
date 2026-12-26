/** 真实浏览器：α 散射的时间轴与参数一致，2D/3D 切换不丢时间，改参后仍可到达末帧。 */
/* global window */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Buffer } = require('node:buffer');
const { chromium } = require('playwright');

async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const out = process.env.ALPHA_SCREENSHOT_DIR;
    if (out) fs.mkdirSync(out, { recursive: true });
    try {
        for (const [width, height] of [
            [320, 640],
            [390, 844],
            [1366, 768],
            [1440, 900]
        ]) {
            const page = await browser.newPage({ viewport: { width, height } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.addInitScript(() => {
                window.alphaBoardReadout = [];
                const original = window.CanvasRenderingContext2D.prototype.fillText;
                window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
                    if (this.canvas.closest?.('.canvas-wrapper--readout-bands')) {
                        window.alphaBoardReadout.push(String(text));
                        if (window.alphaBoardReadout.length > 250) window.alphaBoardReadout.splice(0, 100);
                    }
                    return original.call(this, text, ...args);
                };
            });
            await page.goto(process.env.BASE_URL || 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
            if (width <= 820) await page.getByRole('button', { name: '实验目录', exact: true }).click();
            await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
            await page.locator('.directory-scene').evaluateAll(els => {
                const el = els.find(e => e.querySelector('span')?.textContent.trim() === 'α 粒子散射实验');
                if (!el) throw Error('α 粒子散射实验');
                el.click();
            });
            await page.locator('.stage-heading h2').filter({ hasText: 'α 粒子散射实验' }).waitFor();
            const stage = page.locator('.stage-viewport');
            const slider = page.locator('.playback-controls input[type=range]');
            const two = page.getByRole('button', { name: /2D 板书/ });
            const three = page.getByRole('button', { name: /3D 器材/ });
            const cdp = await page.context().newCDPSession(page);
            const waitDuration = async target => {
                await page.waitForFunction(
                    target => Number(document.querySelector('.playback-controls input[type=range]')?.max) === target,
                    target
                );
            };
            const screenshot = async name => {
                if (!out) return;
                await stage.scrollIntoViewIfNeeded();
                const result = await cdp.send('Page.captureScreenshot', {
                    format: 'jpeg',
                    quality: 80,
                    fromSurface: true
                });
                fs.writeFileSync(path.join(out, `${width}-${name}.jpg`), Buffer.from(result.data, 'base64'));
            };
            const geometry = async () => {
                const state = await stage.evaluate(el => {
                    const canvas = el.querySelector('canvas');
                    return {
                        height: canvas.clientHeight,
                        stageHeight: el.clientHeight,
                        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
                    };
                });
                assert(state.stageHeight + 2 >= state.height, JSON.stringify(state));
                assert(state.overflow <= 2, JSON.stringify(state));
            };
            const setMode = async button => {
                if (!(await button.getAttribute('class')).includes('btn-primary'))
                    await button.evaluate(el => el.click());
                await stage.locator('canvas').first().waitFor();
                await page.waitForFunction(() => document.querySelectorAll('.equipment-loading').length === 0);
            };
            await waitDuration(5);
            await setMode(three);
            await geometry();
            await screenshot('3d-initial');
            await slider.fill('2.5');
            assert.equal(Number(await slider.inputValue()), 2.5);
            await page.evaluate(() => {
                window.alphaBoardReadout = [];
            });
            await setMode(two);
            await page.waitForFunction(() => window.alphaBoardReadout.includes('t = 2.50 / 5.00 s'));
            assert.equal(Number(await slider.inputValue()), 2.5);
            await geometry();
            await screenshot('2d-half');
            const inspector = page.getByRole('button', { name: '展开实验面板' });
            if (await inspector.count()) await inspector.click();
            const paramTab = page.getByRole('button', { name: /参数调试/ });
            if (await paramTab.count()) await paramTab.click();
            const durationParam = page.getByRole('slider', { name: '模拟时长', exact: true });
            await durationParam.waitFor();
            for (const duration of [2, 10]) {
                await durationParam.fill(String(duration));
                await waitDuration(duration);
                await page.locator('.playback-controls button[title="重置"]').evaluate(el => el.click());
                await page.evaluate(() => {
                    window.alphaBoardReadout = [];
                });
                await slider.fill(String(duration));
                assert.equal(Number(await slider.inputValue()), duration);
                await page.waitForFunction(
                    duration =>
                        window.alphaBoardReadout.includes(`t = ${duration.toFixed(2)} / ${duration.toFixed(2)} s`),
                    duration
                );
            }
            const targetParam = page.getByRole('slider', { name: '靶核电荷数 Z', exact: true });
            await page.evaluate(() => {
                window.alphaBoardReadout = [];
            });
            await targetParam.fill('13');
            await page.waitForFunction(() => window.alphaBoardReadout.includes('Z = 13'));
            const closeInspector = page.getByRole('button', { name: '收起实验面板' });
            if (width <= 820 && (await closeInspector.count())) await closeInspector.click();
            await page.evaluate(() => {
                window.alphaBoardReadout = [];
            });
            await slider.fill('10');
            await page.waitForFunction(() => window.alphaBoardReadout.includes('t = 10.00 / 10.00 s'));
            await screenshot('2d-final-z13');
            await setMode(three);
            assert.equal(Number(await slider.inputValue()), 10);
            await geometry();
            await screenshot('3d-final-z13');
            await page.locator('.playback-controls button[title="重置"]').click();
            assert.equal(Number(await slider.inputValue()), 0);
            const controls = page.locator('.playback-controls');
            await controls.locator('button[title="前进一步"]').click();
            assert.equal(Number(await slider.inputValue()), 0.5);
            await controls.locator('button[title="后退一步"]').click();
            assert.equal(Number(await slider.inputValue()), 0);
            await controls.locator('button[title="播放"]').click();
            await page.waitForFunction(() => Number(document.querySelector('.timeline-slider')?.value) > 0.05);
            await controls.locator('button[title="暂停"]').click();
            const paused = Number(await slider.inputValue());
            await page.waitForTimeout(120);
            assert.equal(Number(await slider.inputValue()), paused);
            await controls.locator('button[title="重置"]').click();
            assert.equal(Number(await slider.inputValue()), 0);
            assert.deepEqual(errors, []);
            console.log(`${width}×${height} α 散射 5/2/10 秒及 Z=13，2D/3D 时间轴一致 PASS`);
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
