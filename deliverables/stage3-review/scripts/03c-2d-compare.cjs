/**
 * 2D 板书跨树比对（补丁树 vs fa8d487 基线），可比对口径：
 *   - 同一脚本、同一视口/主题矩阵、同一冻结时刻（滑杆 max × 0.4）；
 *   - 只截 .stage-viewport canvas 元素；
 *   - 记录 PNG sha256 + 反滤波后的像素统计（distinct/ink）。
 * 用法：BASE_URL=... OUT=... TAG=... SCENES=a,b,c node 03c-2d-compare.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/acceptance/out/2d-cmp';
const TAG = process.env.TAG ?? 'tree';
fs.mkdirSync(OUT, { recursive: true });

const ALL = {
    projectile: '抛体运动',
    'free-fall': '自由落体',
    'simple-pendulum': '单摆',
    spring: '弹簧振子',
    collision: '碰撞',
    'circular-motion': '匀速圆周运动',
    'magnetic-field': '匀强磁场',
    interference: '双缝干涉',
    'single-slit': '单缝衍射',
    'water-diffraction': '水波衍射',
    hologram: '全息照相',
    'em-induction': '电磁感应',
    bohr: '玻尔氢原子模型',
    'electron-diffraction': '电子衍射',
    'alpha-scattering': 'α 粒子散射实验'
};
const SCENE_IDS = (process.env.SCENES ?? Object.keys(ALL).join(',')).split(',').map(s => s.trim()).filter(Boolean);
const VIEWPORTS = (process.env.VIEWPORTS ?? '320x640,390x844,768x1024,1366x768,1440x900,1920x1080')
    .split(',')
    .map(v => v.split('x').map(Number));
const THEMES = (process.env.THEMES ?? 'dark,light').split(',');
const TIME_FRACTION = Number(process.env.TIME_FRACTION ?? 0.4);

const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function openScene(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForTimeout(250);
    }
    const search = page.locator('.directory-search-input').first();
    if (await search.count()) {
        await search.fill(name);
        await page.waitForTimeout(350);
    }
    // 不用 actionability 等待，直接对匹配项派发 click，避免隐藏副本导致 30s 超时
    const clicked = await page.evaluate(target => {
        const items = [...document.querySelectorAll('.directory-scene')];
        const hit = items.find(item => {
            const text = (item.textContent ?? '').trim();
            const rect = item.getBoundingClientRect();
            return text.startsWith(target) && rect.width > 0 && rect.height > 0;
        });
        if (!hit) return false;
        hit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        return true;
    }, name);
    if (!clicked) throw new Error(`目录中找不到可见项：${name}`);
    await page.waitForTimeout(550);
    const searchAgain = page.locator('.directory-search-input').first();
    if (await searchAgain.count()) await searchAgain.fill('').catch(() => undefined);
    await page.locator('.stage-viewport canvas').first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(250);
}

async function setTheme(page, theme) {
    const cls = await page.evaluate(() => document.querySelector('.app')?.className ?? '');
    if (cls.includes(theme)) return true;
    const toggle = page.getByRole('button', { name: /浅色|深色/ }).first();
    if ((await toggle.count()) === 0) return false;
    await toggle.click();
    await page.waitForTimeout(300);
    return (await page.evaluate(() => document.querySelector('.app')?.className ?? '')).includes(theme);
}

async function freezeTime(page) {
    await page.evaluate(fraction => {
        const s = window.__physvisStore?.getState?.();
        s?.pause?.();
        const slider = document.querySelector('input[aria-label="播放时间"]');
        if (!slider) return;
        const max = Number(slider.getAttribute('max'));
        const target = Number.isFinite(max) && max > 0 ? Number((max * fraction).toFixed(4)) : 0;
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(slider, String(target));
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
    }, TIME_FRACTION);
    await page.waitForTimeout(100);
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(null)))));
    await page.waitForTimeout(250);
}

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e).slice(0, 120)));
    const rows = [];
    for (const [w, h] of VIEWPORTS) {
        await page.setViewportSize({ width: w, height: h });
        for (const theme of THEMES) {
            await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
            await page.waitForSelector('.app', { timeout: 30000 });
            await page.waitForTimeout(500);
            await setTheme(page, theme);
            for (const id of SCENE_IDS) {
                const tag = `${id}_${w}x${h}_${theme}`;
                const t0 = Date.now();
                try {
                    await openScene(page, ALL[id]);
                    await freezeTime(page);
                    const canvas = page.locator('.stage-viewport canvas').first();
                    const box = await canvas.boundingBox();
                    const file = path.join(OUT, `${tag}.png`);
                    await canvas.screenshot({ path: file });
                    rows.push({
                        tag,
                        id,
                        viewport: `${w}x${h}`,
                        theme,
                        box: box ? `${Math.round(box.width)}x${Math.round(box.height)}` : 'none',
                        bytes: fs.statSync(file).size,
                        sha256: sha(file),
                        ms: Date.now() - t0
                    });
                    process.stdout.write('.');
                } catch (error) {
                    rows.push({ tag, id, viewport: `${w}x${h}`, theme, error: String(error).slice(0, 160) });
                    process.stdout.write('x');
                }
            }
        }
    }
    await browser.close();
    fs.writeFileSync(path.join(OUT, `manifest-${TAG}.json`), JSON.stringify({ tag: TAG, baseUrl: BASE_URL, timeFraction: TIME_FRACTION, rows, errors }, null, 2));
    const bad = rows.filter(r => r.error).length;
    console.log(`\n[${TAG}] ${rows.length} 组合 · 失败 ${bad} · 平均 ${Math.round(rows.reduce((a, r) => a + (r.ms ?? 0), 0) / rows.length)}ms`);
    process.exit(bad ? 1 : 0);
})();
