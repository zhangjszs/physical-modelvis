/**
 * WP02 缺陷复现探针 — 逐场景采集画布文字/像素与 DOM 参数控件状态。
 *
 * 用法: node .wp02-evidence/repro.mjs [before|after]
 * 输出: .wp02-evidence/<phase>/<scene>.png + report.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const PHASE = process.argv[2] || 'before';
const OUT = path.resolve('.wp02-evidence', PHASE);
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173/';

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

async function openScene(name, { to2d = false } = {}) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
        window.__texts = [];
        const orig = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...rest) {
            if (window.__texts.length < 40000) {
                window.__texts.push({ text: String(text), x: Number(x), y: Number(y) });
            }
            return orig.call(this, text, x, y, ...rest);
        };
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    await page.locator('.directory-scene').evaluateAll((els, sceneName) => {
        const el = els.find(e => e.querySelector('span')?.textContent?.trim() === sceneName);
        if (!el) throw new Error(`scene not found: ${sceneName}`);
        el.click();
    }, name);
    await page.waitForTimeout(1500);
    if (to2d) {
        const btn = page.locator('button[title="切换到 2D 板书示意模式"]');
        if (await btn.count()) {
            await btn.first().click();
            await page.waitForTimeout(900);
        }
    }
    // 每次采集前清空, 只保留稳定帧
    await page.evaluate(() => {
        window.__texts.length = 0;
    });
    await page.waitForTimeout(600);
    return page;
}

const readCanvasMeta = page =>
    page.evaluate(() => {
        const c = document.querySelector('.canvas-wrapper canvas');
        if (!c) return null;
        const ctx = c.getContext('2d');
        const img = ctx.getImageData(0, 0, c.width, c.height);
        window.__img = { data: img.data, w: c.width, h: c.height };
        return {
            bufferW: c.width,
            bufferH: c.height,
            cssW: parseFloat(c.style.width || '0'),
            cssH: parseFloat(c.style.height || '0'),
            dpr: c.width / Math.max(1, parseFloat(c.style.width || '1')),
            texts: window.__texts.slice(-4000)
        };
    });

/** 统计某颜色像素的 y 范围 (device px) */
const colorExtent = (page, rgb, tol = 26, box = null) =>
    page.evaluate(
        ({ rgb, tol, box }) => {
            const { data, w, h } = window.__img;
            const [r, g, b] = rgb;
            let minY = Infinity;
            let maxY = -Infinity;
            let count = 0;
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    if (box && (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1)) continue;
                    const i = (y * w + x) * 4;
                    if (
                        Math.abs(data[i] - r) <= tol &&
                        Math.abs(data[i + 1] - g) <= tol &&
                        Math.abs(data[i + 2] - b) <= tol &&
                        data[i + 3] > 128
                    ) {
                        count++;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            return { minY, maxY, count, w, h };
        },
        { rgb, tol, box }
    );

const report = {};

async function shot(page, file) {
    await page.screenshot({ path: path.join(OUT, file), fullPage: false });
}

// ---------------------------------------------------------------- 1. 力的合成
{
    const page = await openScene('力的合成 (平行四边形定则)', { to2d: true });
    await page.evaluate(() => window.__texts && (window.__texts.length = 0));
    await page.waitForTimeout(500);
    const meta = await readCanvasMeta(page);
    await shot(page, 'force-composition-2d.png');
    const texts = meta.texts.map(t => t.text);
    report['force-composition'] = {
        hud: texts.filter(t => /^(θ|F|F₁|F₂|φ)/.test(t)).slice(0, 40),
        formula: texts.filter(t => /cos|= .*N|√/.test(t)).slice(0, 20),
        infobar: texts.filter(t => /F₁=.*F₂=/.test(t)).slice(0, 5),
        arcLabel: texts.find(t => /^θ=\d+°$/.test(t)) ?? null
    };
    await page.close();
}

// ---------------------------------------------------------------- 2. 热敏电阻
{
    const page = await openScene('热敏电阻 (R-T特性)', { to2d: true });
    const meta = await readCanvasMeta(page);
    await shot(page, 'thermistor-2d.png');
    const texts = meta.texts.map(t => t.text);
    report.thermistor = {
        negativeTicks: texts.filter(t => /^-\d/.test(t)),
        tickLike: texts.filter(t => /e[+-]\d$/.test(t)),
        chartTitle: texts.find(t => /R-T/.test(t)) ?? null
    };
    await page.close();
}

// ---------------------------------------------------------------- 3. 光敏电阻
{
    const page = await openScene('光敏电阻 (R-L特性)', { to2d: true });
    const meta = await readCanvasMeta(page);
    await shot(page, 'photoresistor-2d.png');
    const texts = meta.texts.map(t => t.text);
    report.photoresistor = {
        negativeTicks: texts.filter(t => /^-\d/.test(t)),
        tickLike: texts.filter(t => /e[+-]\d$/.test(t)),
        chartTitle: texts.find(t => /R-E/.test(t)) ?? null
    };
    await page.close();
}

// ---------------------------------------------------------------- 4. 光控开关
{
    const page = await openScene('光控开关 (光敏+继电器)', { to2d: true });
    const meta = await readCanvasMeta(page);
    await shot(page, 'light-control-switch-2d.png');
    const texts = meta.texts.map(t => t.text);
    const thr = meta.texts.find(t => /^L_crit=/.test(t.text));
    // 曲线 (#fbbf24) 在图表区域内的像素范围
    const cssW = meta.cssW;
    const cssH = meta.cssH;
    const box = {
        x0: Math.round(0.42 * cssW * meta.dpr),
        x1: Math.round(0.97 * cssW * meta.dpr),
        y0: Math.round(50 * meta.dpr),
        y1: Math.round((50 + 0.42 * cssH) * meta.dpr)
    };
    const curve = await colorExtent(page, [251, 191, 36], 18, box);
    report['light-control-switch'] = {
        thresholdText: thr ?? null,
        chartBoxCss: { x: 0.42 * cssW, y: 50, w: 0.55 * cssW, h: 0.42 * cssH },
        curveExtentDevice: curve,
        tickLike: texts.filter(t => /e[+-]\d$/.test(t)),
        logMention: texts.filter(t => /对数|log/.test(t))
    };
    await page.close();
}

// ---------------------------------------------------------------- 5. 小灯泡
{
    const page = await openScene('小灯泡伏安特性', { to2d: true });
    const meta = await readCanvasMeta(page);
    await shot(page, 'bulb-vi-2d.png');
    const cssW = meta.cssW;
    const cssH = meta.cssH;
    const box = {
        x0: Math.round(70 * meta.dpr),
        x1: Math.round((cssW - 30) * meta.dpr),
        y0: Math.round(50 * meta.dpr),
        y1: Math.round((cssH - 50) * meta.dpr)
    };
    const curve = await colorExtent(page, [245, 158, 11], 16, box);
    const texts = meta.texts.map(t => t.text);
    report['bulb-vi'] = {
        curveExtentDevice: curve,
        plotBoxDevice: box,
        plotHeightDevice: box.y1 - box.y0,
        axisLabels: texts.filter(t => /(V|A)$/.test(t)).slice(0, 10),
        numericTicks: texts.filter(t => /^-?\d+(\.\d+)?$/.test(t)).slice(0, 20),
        hud: texts.filter(t => /_op/.test(t)).slice(0, 10)
    };
    await page.close();
}

// ---------------------------------------------------------------- 6. 声波波形
{
    const page = await openScene('声音波形 (纯音+复合)', { to2d: true });
    const meta = await readCanvasMeta(page);
    await shot(page, 'sound-waveform-2d.png');
    const curve = await colorExtent(page, [56, 189, 248], 20);
    const centerDevice = (meta.cssH / 2) * meta.dpr;
    report['sound-waveform'] = {
        curveExtentDevice: curve,
        centerDevice,
        amplitudeDevice: curve.count ? Math.max(Math.abs(curve.minY - centerDevice), Math.abs(curve.maxY - centerDevice)) : 0,
        texts: meta.texts.map(t => t.text).filter(t => /f =|v =|λ/.test(t)).slice(0, 10)
    };
    await page.close();
}

// ---------------------------------------------------------------- 7. 卡文迪什
{
    const page = await openScene('卡文迪什扭秤测 G');
    const panel = page.locator('.param-item').filter({ hasText: '悬丝扭转常数' }).first();
    const slider = panel.locator('input[type=range]');
    const numberInput = panel.locator('input[type=number]');
    const attrs = await slider.evaluate(el => ({
        min: el.min,
        max: el.max,
        step: el.step,
        value: el.value,
        valueAsNumber: el.valueAsNumber
    }));
    const before = await numberInput.inputValue();
    // 拖动滑块到中间位置
    const box = await slider.boundingBox();
    let after = before;
    if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 8 });
        await page.mouse.up();
        await page.waitForTimeout(400);
        after = await numberInput.inputValue();
    }
    await shot(page, 'cavendish-panel.png');
    report.cavendish = { sliderAttrs: attrs, numericBefore: before, numericAfterDrag: after, moved: before !== after };
    await page.close();
}

fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
