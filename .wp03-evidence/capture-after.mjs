/** 修复后证据截图：α 2D/3D、演示时间标签、静态场景禁用播放。 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = process.env.OUT_DIR || '/workspace/physical-modelvis-h8jlev41/.wp03-evidence/after';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173/';

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

async function open(name) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    const ok = await page.locator('.directory-scene').evaluateAll((els, target) => {
        const el = els.find(e => e.querySelector('span')?.textContent.trim() === target);
        el?.click();
        return !!el;
    }, name);
    if (!ok) throw new Error(`scene not found: ${name}`);
    await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
    await page.waitForTimeout(600);
    return page;
}

// 1. α 2D 暂停读数（画布与控件同刻）
{
    const page = await open('α 粒子散射实验');
    const two = page.getByRole('button', { name: /2D 板书/ });
    if (await two.count()) await two.click();
    await page.waitForTimeout(500);
    await page.locator('.playback-controls button[title="播放"]').click();
    await page.waitForTimeout(900);
    await page.locator('.playback-controls button[title="暂停"]').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(OUT, '10-alpha-2d-paused.png') });
    const slider = await page.locator('.playback-controls input[type=range]').inputValue();
    const labels = await page.locator('.playback-controls .time-label').allTextContents();
    console.log('alpha 2d:', { slider, labels });
    await page.close();
}

// 2. α 3D 器材（时间保持）
{
    const page = await open('α 粒子散射实验');
    const three = page.getByRole('button', { name: /3D 器材/ });
    if (await three.count()) await three.click();
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(OUT, '11-alpha-3d.png') });
    const slider = await page.locator('.playback-controls input[type=range]').inputValue();
    const labels = await page.locator('.playback-controls .time-label').allTextContents();
    console.log('alpha 3d:', { slider, labels });
    await page.close();
}

// 3. 演示时间标签（水波衍射）
{
    const page = await open('水波衍射 (遇障碍物)');
    await page.waitForTimeout(600);
    const note = await page.locator('.static-board-note').allTextContents();
    const labels = await page.locator('.playback-controls .time-label').allTextContents();
    await page.screenshot({ path: path.join(OUT, '12-demo-clock.png') });
    console.log('demo note:', note, labels);
    await page.close();
}

// 4. 静态示意禁用播放（油膜法）
{
    const page = await open('油膜法测分子直径');
    await page.waitForTimeout(600);
    const note = await page.locator('.static-board-note').allTextContents();
    const disabled = await page.locator('.playback-controls input[type=range]').isDisabled();
    await page.screenshot({ path: path.join(OUT, '13-static-disabled.png') });
    console.log('static note:', note, 'sliderDisabled:', disabled);
    await page.close();
}

// 5. 窄屏 α 2D
{
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    await page.locator('.directory-scene').evaluateAll(els => {
        els.find(e => e.querySelector('span')?.textContent.trim() === 'α 粒子散射实验')?.click();
    });
    await page.locator('.stage-heading h2').filter({ hasText: 'α 粒子散射实验' }).waitFor();
    const two = page.getByRole('button', { name: /2D 板书/ });
    if (await two.count()) await two.click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, '14-alpha-narrow.png') });
    await page.close();
}

await browser.close();
