/**
 * WP02 补充验收: 力的合成 3D 器材与窄屏 (390×844) 一致性。
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve('.wp02-evidence/after');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

async function open(name, viewport) {
    const page = await browser.newPage({ viewport });
    await page.addInitScript(() => {
        window.__texts = [];
        const orig = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...rest) {
            if (window.__texts.length < 20000) window.__texts.push(String(t));
            return orig.call(this, t, x, y, ...rest);
        };
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    await page.locator('.directory-scene').evaluateAll((els, n) => {
        const el = els.find(e => e.querySelector('span')?.textContent?.trim() === n);
        if (!el) throw new Error(n);
        el.click();
    }, name);
    await page.waitForTimeout(2500);
    return page;
}

const report = {};

// 3D 器材: 默认 theta=90°, 标牌应显示 F_合=5.00N
{
    const page = await open('力的合成 (平行四边形定则)', { width: 1440, height: 900 });
    const badge = await page.locator('.static-board-note').allTextContents();
    report.forceComposition3d = { playbackBadges: badge };
    await page.screenshot({ path: path.join(OUT, 'force-composition-3d.png') });
    await page.close();
}

// 窄屏 390×844: 播放条口径标注不得溢出 (先按桌面打开, 再改视口, 避免侧栏折叠导致目录不可见)
{
    const page = await open('力的合成 (平行四边形定则)', { width: 1440, height: 900 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    await page.locator('button[title="切换到 2D 板书示意模式"]').first().click().catch(() => {});
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => {
        const bar = document.querySelector('.playback-controls');
        if (!bar) return null;
        return { scrollW: bar.scrollWidth, clientW: bar.clientWidth };
    });
    report.narrow = { playbackControls: overflow };
    await page.screenshot({ path: path.join(OUT, 'force-composition-narrow.png') });
    await page.close();
}

fs.writeFileSync(path.join(OUT, 'extra.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
