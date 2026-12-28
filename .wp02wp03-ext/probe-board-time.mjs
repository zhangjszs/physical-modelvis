/**
 * 第二轮复查收口证据: 亚秒场景板书 `t` 行精度 (必修 2)。
 *
 * 用法: node .wp02wp03-ext/probe-board-time.mjs
 *   前置: visualization 已 build, vite preview 在 4191。
 * 产物: .wp02wp03-ext/screens/req-fix/5-board-time-*.png + board-time-evidence.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '/workspace/physical-modelvis-h8jlev41/node_modules/playwright/index.mjs';

const BASE = process.env.PROBE_BASE ?? 'http://localhost:4191/';
const OUT = path.resolve('.wp02wp03-ext/screens/req-fix');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
    headless: true,
    executablePath: '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}?probe=board-time`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.directory-scene', { timeout: 30000 });

const click = text =>
    page.evaluate(t => {
        const hit = [...document.querySelectorAll('button, [role="tab"]')].find(
            el => (el.textContent ?? '').trim().includes(t)
        );
        hit?.click();
        return !!hit;
    }, text);

async function openScene(name) {
    const ok = await page.evaluate(target => {
        const hit = [...document.querySelectorAll('.directory-scene')].find(
            el => (el.querySelector('span')?.textContent ?? '').trim() === target
        );
        if (!hit) return false;
        hit.click();
        return true;
    }, name);
    if (!ok) throw new Error(`未找到场景: ${name}`);
    await page.waitForFunction(
        target =>
            [...document.querySelectorAll('.directory-scene.active')].some(
                el => (el.querySelector('span')?.textContent ?? '').trim() === target
            ),
        name,
        { timeout: 10000 }
    );
    await page.waitForTimeout(900);
}

const readControls = () =>
    page.evaluate(() => {
        const q = sel => [...document.querySelectorAll(sel)];
        const slider = document.querySelector('.playback-controls .timeline-slider');
        return {
            labels: q('.playback-controls .time-label').map(e => (e.textContent ?? '').trim()),
            aria: slider?.getAttribute('aria-valuetext') ?? null,
            notes: q('.playback-controls .static-board-note').map(e => (e.textContent ?? '').trim())
        };
    });

const evidence = { at: new Date().toISOString(), base: BASE, scenes: {} };

for (const name of ['匀强磁场', '电磁复合场']) {
    await openScene(name);
    await click('2D 板书');
    const before = await readControls();
    const stepBtn = page.locator('.playback-controls button[title="前进一步"]');
    for (let i = 0; i < 2; i++) {
        await stepBtn.click();
        await page.waitForTimeout(350);
    }
    const after = await readControls();
    const file = `5-board-time-${name}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    evidence.scenes[name] = { before, after, screenshot: file };
}

fs.writeFileSync(path.join(OUT, '..', 'board-time-evidence.json'), `${JSON.stringify(evidence, null, 2)}\n`);
console.log(JSON.stringify(evidence, null, 2));
await browser.close();
