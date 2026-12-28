/** 采样若干场景的「画布时间文本 / 滑块 max / 图表游标」格式，确认 H2（时长双口径）影响面。 */
import { chromium } from 'playwright';

const scenes = ['水波衍射 (遇障碍物)', '全息照相 (干涉记录)', '单摆 (简谐运动)', '抛体运动 (平抛+斜抛)'];
const browser = await chromium.launch({
    headless: true,
    executablePath: '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.addInitScript(() => {
    window.__texts = [];
    const orig = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        const s = String(text);
        if (/^t = /.test(s)) {
            window.__texts.push({
                s,
                band: !!this.canvas?.parentElement?.className?.includes?.('readout-bands')
            });
        }
        return orig.call(this, text, ...args);
    };
});
await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
for (const name of scenes) {
    const clicked = await page.locator('.directory-scene').evaluateAll((els, target) => {
        const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
        if (!el) return false;
        el.click();
        return true;
    }, name);
    if (!clicked) {
        console.log(name, 'NOT FOUND');
        continue;
    }
    await page.waitForTimeout(900);
    const two = page.getByRole('button', { name: /2D 板书/ });
    if (await two.count()) await two.click();
    await page.waitForTimeout(700);
    await page.evaluate(() => {
        window.__texts = [];
    });
    const info = await page.evaluate(() => {
        const s = document.querySelector('.playback-controls input[type=range]');
        return { sliderMax: s ? Number(s.max) : null, sliderVal: s ? Number(s.value) : null };
    });
    await page.locator('.playback-controls button[title="播放"]').click().catch(() => {});
    await page.waitForTimeout(900);
    const texts = await page.evaluate(() => [...new Set(window.__texts.map(t => t.s))].slice(-6));
    const info2 = await page.evaluate(() => {
        const s = document.querySelector('.playback-controls input[type=range]');
        return { sliderMax: s ? Number(s.max) : null, sliderVal: s ? Number(s.value) : null };
    });
    const controls = await page.locator('.playback-controls .time-label').allTextContents();
    console.log(JSON.stringify({ name, before: info, after: info2, controls, texts }));
    await page.locator('.playback-controls button[title="暂停"]').click().catch(() => {});
}
await browser.close();
