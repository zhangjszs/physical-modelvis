/**
 * 第一阶段独立复查 5 项必修的浏览器复验探针。
 *
 * 用法: node .wp02wp03-ext/probe-req-fixes.mjs
 *   前置: visualization 已 `npm run build`，`vite preview` 在 4173 端口。
 * 产物: .wp02wp03-ext/screens/req-fix/*.png + req-fix-evidence.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '/workspace/physical-modelvis-h8jlev41/node_modules/playwright/index.mjs';

const BASE = process.env.PROBE_BASE ?? 'http://localhost:4173/';
const OUT = path.resolve('.wp02wp03-ext/screens/req-fix');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
    headless: true,
    executablePath: '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${BASE}?probe=req-fix`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.directory-scene', { timeout: 30000 });

const scenes = await page.$$eval('.directory-scene span:first-child', els =>
    els.map((e, i) => ({ i, text: (e.textContent ?? '').trim() }))
);

async function openScene(name) {
    // 目录按分类折叠, 目标场景可能不在可视区; 在页面内直接触发 click,
    // 与视觉可见性无关 (React onClick 照常派发)。
    const clicked = await page.evaluate(target => {
        const hit = [...document.querySelectorAll('.directory-scene')].find(
            el => (el.querySelector('span')?.textContent ?? '').trim() === target
        );
        if (!hit) return false;
        hit.click();
        return true;
    }, name);
    if (!clicked) throw new Error(`未找到场景: ${name}`);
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

async function showBoard() {
    // 图表类证据必须切到「2D 板书」页签, 默认页签是 3D 器材。
    const ok = await page.evaluate(() => {
        const tab = [...document.querySelectorAll('button, [role="tab"]')].find(
            el => (el.textContent ?? '').trim().includes('2D 板书')
        );
        if (!tab) return false;
        tab.click();
        return true;
    });
    if (!ok) throw new Error('未找到「2D 板书」页签');
    await page.waitForTimeout(700);
}

const readControls = () =>
    page.evaluate(() => {
        const q = sel => [...document.querySelectorAll(sel)];
        const slider = document.querySelector('.playback-controls .timeline-slider');
        return {
            notes: q('.playback-controls .static-board-note').map(e => (e.textContent ?? '').trim()),
            labels: q('.playback-controls .time-label').map(e => (e.textContent ?? '').trim()),
            slider: slider ? { value: slider.value, max: slider.max, step: slider.step, aria: slider.getAttribute('aria-valuetext') } : null,
            buttons: q('.playback-controls button').map(b => ({
                title: b.getAttribute('title'),
                aria: b.getAttribute('aria-label'),
                disabled: b.disabled
            }))
        };
    });

async function setSlider(fraction) {
    await page.evaluate(f => {
        const slider = document.querySelector('.playback-controls .timeline-slider');
        const max = Number(slider.max);
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(slider, String(max * f));
        slider.dispatchEvent(new Event('input', { bubbles: true }));
    }, fraction);
    await page.waitForTimeout(600);
}

const evidence = { at: new Date().toISOString(), base: BASE, scenes: {} };

// 1. 小灯泡: 工作点读数
await openScene('小灯泡伏安特性');
await showBoard();
await page.screenshot({ path: path.join(OUT, '1-bulb-vi-working-point.png') });
evidence.scenes['bulb-vi'] = { controls: await readControls() };

// 2. 光控开关: 0/25/50/75/100% 进度下的游标
await openScene('光控开关 (光敏+继电器)');
await showBoard();
evidence.scenes['light-control-switch'] = { progress: [] };
for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    await setSlider(f);
    const name = `2-light-control-switch-${String(Math.round(f * 100)).padStart(3, '0')}pct.png`;
    await page.screenshot({ path: path.join(OUT, name) });
    evidence.scenes['light-control-switch'].progress.push({
        fraction: f,
        controls: await readControls(),
        screenshot: name
    });
}

// 3. α 散射: 演示轴标注 + 读数分母
await openScene('α 粒子散射实验');
await showBoard();
await page.screenshot({ path: path.join(OUT, '3-alpha-scattering-axis.png') });
evidence.scenes['alpha-scattering'] = { controls: await readControls() };

// 4. 亚毫秒采样场景: 单步前后读数
evidence.scenes.step = {};
for (const name of ['匀强磁场', '电磁复合场', '互感现象 (双线圈)']) {
    await openScene(name);
    const before = await readControls();
    const stepBtn = page.locator('.playback-controls button[title="前进一步"]');
    const enabled = await stepBtn.isEnabled();
    if (enabled) {
        await stepBtn.click();
        await page.waitForTimeout(400);
        await stepBtn.click();
        await page.waitForTimeout(400);
    }
    const after = await readControls();
    const file = `4-step-${name.replace(/[^\w\u4e00-\u9fa5]+/g, '_')}.png`;
    await page.screenshot({ path: path.join(OUT, file) });
    evidence.scenes.step[name] = { before, after, enabled, screenshot: file };
}

fs.writeFileSync(path.join(OUT, '..', 'req-fix-evidence.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
await browser.close();
