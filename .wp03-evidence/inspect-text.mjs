/** 抓取 α 场景画布上的全部时间类文本，确认读数格式与所在 canvas。 */
import { chromium } from 'playwright';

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
        if (s.includes('t =') || s.includes('/')) {
            window.__texts.push({
                s,
                canvasClass: this.canvas?.className || '',
                parentClass: this.canvas?.parentElement?.className || ''
            });
        }
        return orig.call(this, text, ...args);
    };
});
await page.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
await page.locator('.directory-scene').evaluateAll(els => {
    const el = els.find(e => e.querySelector('span')?.textContent.trim() === 'α 粒子散射实验');
    el?.click();
});
await page.locator('.stage-heading h2').filter({ hasText: 'α 粒子散射实验' }).waitFor();
const two = page.getByRole('button', { name: /2D 板书/ });
if (await two.count()) await two.click();
await page.waitForTimeout(800);
await page.locator('.playback-controls button[title="播放"]').click();
await page.waitForTimeout(1200);
const texts = await page.evaluate(() => window.__texts.slice(-40));
const uniq = [...new Set(texts.map(t => JSON.stringify(t)))];
console.log(uniq.join('\n'));
console.log('--- dom readouts ---');
console.log(await page.locator('.time-label').allTextContents());
console.log(await page.locator('.canvas-wrapper--readout-bands canvas').count());
await page.screenshot({ path: '/workspace/physical-modelvis-h8jlev41/.wp03-evidence/before/00-alpha-playing.png' });
await browser.close();
