#!/usr/bin/env node
/**
 * R3 复核用：3D 场景「首次挂载 / 同挂载重复 / 切走再回来（复用 Scene+Camera）/ 新页面重挂载」
 * 四张同刻截图互比，判断画面差异来自「Scene 复用」还是「仿真/渲染的 run-to-run 抖动」。
 * 只读：只驱动 preview 界面 + 截图 + 像素比对，不改仓库。
 *
 * 用法: BASE_URL=http://127.0.0.1:4322/ NODE_PATH=/tmp/wp08b/node_modules node /tmp/shadow-ab.cjs
 */
const fs = require('node:fs');
const { chromium } = require('playwright');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4322/';
const OUT = process.env.OUT || '/tmp/wp08-evidence';
const SCENE = process.env.SCENE || '抛体运动 (平抛+斜抛)';
const OTHER = process.env.OTHER || '单摆 (简谐运动)';

function glProbe() {
    const counters = { contexts: 0, textures: 0, framebuffers: 0, buffers: 0, programs: 0 };
    const wrap = (proto, name, onCall) => {
        if (!proto || typeof proto[name] !== 'function') return;
        const native = proto[name];
        proto[name] = function (...args) {
            onCall();
            return native.apply(this, args);
        };
    };
    for (const proto of [
        window.WebGLRenderingContext ? WebGLRenderingContext.prototype : null,
        window.WebGL2RenderingContext ? WebGL2RenderingContext.prototype : null
    ]) {
        if (!proto) continue;
        for (const [suffix, key] of [
            ['Buffer', 'buffers'],
            ['Texture', 'textures'],
            ['Program', 'programs'],
            ['Framebuffer', 'framebuffers']
        ]) {
            wrap(proto, 'create' + suffix, () => (counters[key] += 1));
            wrap(proto, 'delete' + suffix, () => (counters[key] = Math.max(0, counters[key] - 1)));
        }
    }
    const nativeGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
        const ctx = nativeGetContext.call(this, type, ...rest);
        if (ctx && (type === 'webgl2' || type === 'webgl') && !this.__abCounted) {
            this.__abCounted = true;
            counters.contexts += 1;
        }
        return ctx;
    };
    window.__ab = counters;
}

async function openScene(page, name) {
    await page.evaluate(() => document.querySelectorAll('details').forEach(d => (d.open = true)));
    const clicked = await page.$$eval(
        '.directory-scene',
        (els, target) => {
            const el = [...els].find(e => (e.querySelector('span')?.textContent || '').trim() === target);
            if (!el) return false;
            el.click();
            return true;
        },
        name
    );
    if (!clicked) throw new Error('目录里找不到场景: ' + name);
    await page.waitForFunction(
        target => {
            const el = document.querySelector('.directory-scene.active span');
            return el ? el.textContent.trim() === target : false;
        },
        name,
        { timeout: 30000 }
    );
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function to3D(page) {
    const three = page.getByRole('button', { name: /3D 器材/ });
    await three.click();
    await page.waitForFunction(() => document.querySelectorAll('.equipment-loading').length === 0, undefined, {
        timeout: 60000
    });
    await page.waitForTimeout(2500);
}

/** 暂停并把时间轴钉到固定值，返回钉住结果（两次截图必须同一时刻） */
async function stabilize(page) {
    const pause = page.locator('.playback-controls button[title="暂停"]');
    if (await pause.count()) await pause.click({ timeout: 8000 }).catch(() => {});
    const pinned = await page.evaluate(() => {
        const slider = document.querySelector('.playback-controls input[type=range]');
        if (!slider) return null;
        const target = Math.min(0.1, Number(slider.max) || 0.1);
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(slider, String(target));
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        slider.dispatchEvent(new Event('change', { bubbles: true }));
        return { target, actual: Number(slider.value), max: Number(slider.max) };
    });
    await page.waitForTimeout(900);
    return pinned;
}

async function pickCanvas(page) {
    const idx = await page.evaluate(() => {
        const all = [...document.querySelectorAll('.stage-viewport canvas')];
        return all.findIndex(c => c.offsetParent !== null && c.getBoundingClientRect().width > 200);
    });
    if (idx < 0) throw new Error('舞台里没有可见画布');
    return page.locator('.stage-viewport canvas').nth(idx);
}

/** 重复截图直到连续两次完全一致 */
async function stableShot(page, canvas) {
    let prev = null;
    for (let i = 0; i < 12; i++) {
        await page.waitForTimeout(400);
        const buf = await canvas.screenshot();
        if (prev && Buffer.compare(prev, buf) === 0) return buf;
        prev = buf;
    }
    throw new Error('画布在 12 次采样内没有稳定');
}

/** 空白页里做像素比对（不依赖图像库） */
async function diffPng(browser, aB64, bB64) {
    const page = await browser.newPage();
    const result = await page.evaluate(
        async ([a, b]) => {
            const load = src =>
                new Promise((res, rej) => {
                    const img = new Image();
                    img.onload = () => res(img);
                    img.onerror = rej;
                    img.src = 'data:image/png;base64,' + src;
                });
            const [ia, ib] = await Promise.all([load(a), load(b)]);
            if (ia.width !== ib.width || ia.height !== ib.height) return { sizeMismatch: true };
            const draw = img => {
                const c = document.createElement('canvas');
                c.width = img.width;
                c.height = img.height;
                const ctx = c.getContext('2d');
                ctx.drawImage(img, 0, 0);
                return ctx.getImageData(0, 0, img.width, img.height).data;
            };
            const da = draw(ia);
            const db = draw(ib);
            let pixels = 0;
            let maxChannel = 0;
            let minX = 1e9;
            let minY = 1e9;
            let maxX = -1;
            let maxY = -1;
            for (let i = 0; i < da.length; i += 4) {
                const d = Math.max(
                    Math.abs(da[i] - db[i]),
                    Math.abs(da[i + 1] - db[i + 1]),
                    Math.abs(da[i + 2] - db[i + 2])
                );
                if (d > 0) {
                    pixels += 1;
                    const p = i / 4;
                    const x = p % ia.width;
                    const y = Math.floor(p / ia.width);
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
                if (d > maxChannel) maxChannel = d;
            }
            return {
                width: ia.width,
                height: ia.height,
                totalPixels: ia.width * ia.height,
                diffPixels: pixels,
                diffRatio: +(pixels / (ia.width * ia.height)).toFixed(6),
                maxChannelDiff: maxChannel,
                bbox: pixels ? { minX, minY, maxX, maxY } : null
            };
        },
        [aB64, bB64]
    );
    await page.close();
    return result;
}

async function capture(browser, label, page) {
    const pinned = await stabilize(page);
    const canvas = await pickCanvas(page);
    const shot = await stableShot(page, canvas);
    fs.writeFileSync(`${OUT}/shadow-${label}.png`, shot);
    const counts = await page.evaluate(() => ({ ...window.__ab }));
    return { label, pinned, counts, shot };
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const browser = await chromium.launch({
        headless: true,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const report = { base: BASE, scene: SCENE, other: OTHER, captures: [], diffs: {} };
    try {
        const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
        const pageA = await ctxA.newPage();
        pageA.setDefaultTimeout(30000);
        await pageA.addInitScript(glProbe);
        await pageA.goto(BASE, { waitUntil: 'domcontentloaded' });
        await pageA.waitForSelector('.directory-scene', { timeout: 30000 });

        // A: 首次挂载
        await openScene(pageA, SCENE);
        await to3D(pageA);
        const a = await capture(browser, 'a-fresh', pageA);
        // A2: 同一挂载内重复（确定性基线）
        const a2 = await capture(browser, 'a2-same-mount', pageA);

        // B: 切走再回来（复用同一个 Scene/Camera）
        await openScene(pageA, OTHER);
        await pageA.waitForTimeout(800);
        await openScene(pageA, SCENE);
        await to3D(pageA);
        const b = await capture(browser, 'b-reuse', pageA);

        // C: 全新页面重新挂载（run-to-run 基线，与复用无关）
        const ctxC = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
        const pageC = await ctxC.newPage();
        pageC.setDefaultTimeout(30000);
        await pageC.addInitScript(glProbe);
        await pageC.goto(BASE, { waitUntil: 'domcontentloaded' });
        await pageC.waitForSelector('.directory-scene', { timeout: 30000 });
        await openScene(pageC, SCENE);
        await to3D(pageC);
        const c = await capture(browser, 'c-newpage', pageC);

        report.captures = [a, a2, b, c].map(x => ({ label: x.label, pinned: x.pinned, counts: x.counts }));
        const pairs = [
            ['a-fresh__a2-same-mount', a, a2],
            ['a-fresh__b-reuse', a, b],
            ['a-fresh__c-newpage', a, c],
            ['b-reuse__c-newpage', b, c]
        ];
        for (const [name, x, y] of pairs) {
            report.diffs[name] = await diffPng(browser, x.shot.toString('base64'), y.shot.toString('base64'));
            console.log(name, JSON.stringify(report.diffs[name]));
        }
    } finally {
        await browser.close();
    }
    fs.writeFileSync(`${OUT}/shadow-ab.json`, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report.captures, null, 2));
})().catch(e => {
    console.error(e);
    process.exit(1);
});
