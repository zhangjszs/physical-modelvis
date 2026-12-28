/** 逐帧诊断：α 散射画布时间 vs 控件时间 vs 图表游标，量化 H1（提交滞后 + delta 未钳制）与 H2（时长双口径）。 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = process.env.OUT_DIR || '/tmp/wp03-evidence';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://localhost:4173/';

const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.BROWSER_EXECUTABLE || '/opt/google/chrome/chrome',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
});

async function openAlpha() {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
        window.__pb = { canvas: [], frames: [] };
        const orig = window.CanvasRenderingContext2D.prototype.fillText;
        window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
            const s = String(text);
            const m = /^t = ([\d.]+) \/ ([\d.]+) s$/.exec(s);
            if (m) {
                window.__pb.canvas.push({
                    t: performance.now(),
                    cur: Number(m[1]),
                    total: Number(m[2]),
                    where: this.canvas?.closest?.('.canvas-wrapper--readout-bands') ? 'band' : 'canvas'
                });
            } else if (/^t = [\d.]+ s$/.test(s)) {
                window.__pb.canvas.push({
                    t: performance.now(),
                    cur: Number(s.slice(4, -2)),
                    total: null,
                    where: 'hud'
                });
            }
            return orig.call(this, text, ...args);
        };
        const raf = window.requestAnimationFrame.bind(window);
        window.__pbStart = () => {
            const sample = () => {
                const slider = document.querySelector('.playback-controls input[type=range]');
                const last = window.__pb.canvas.at(-1);
                const chartLabel = [...document.querySelectorAll('.chart-panel .time-label, .graph-panel .time-label')]
                    .map(el => el.textContent?.trim())
                    .find(Boolean);
                window.__pb.frames.push({
                    t: performance.now(),
                    slider: slider ? Number(slider.value) : null,
                    max: slider ? Number(slider.max) : null,
                    canvasCur: last ? last.cur : null,
                    canvasTotal: last ? last.total : null,
                    canvasAge: last ? performance.now() - last.t : null,
                    chart: chartLabel ?? null
                });
                if (window.__pb.frames.length > 4000) window.__pb.frames.splice(0, 2000);
                raf(sample);
            };
            raf(sample);
        };
    });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    await page.locator('.directory-scene').evaluateAll(els => {
        const el = els.find(e => e.querySelector('span')?.textContent.trim() === 'α 粒子散射实验');
        if (!el) throw Error('α 粒子散射实验');
        el.click();
    });
    await page.locator('.stage-heading h2').filter({ hasText: 'α 粒子散射实验' }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.playback-controls input[type=range]').length > 0);
    await page.evaluate(() => window.__pbStart());
    return page;
}

function summarize(frames) {
    const withBoth = frames.filter(f => f.slider !== null && f.canvasCur !== null && f.canvasAge !== null && f.canvasAge < 60);
    const diffs = withBoth.map(f => f.slider - f.canvasCur);
    const abs = diffs.map(Math.abs);
    const sorted = [...abs].sort((a, b) => a - b);
    const at = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0;
    return {
        samples: frames.length,
        compared: withBoth.length,
        maxAbsDiff: sorted.at(-1) ?? 0,
        p50AbsDiff: at(0.5),
        p95AbsDiff: at(0.95),
        // 最大正差（控件领先画布）样本
        worst: withBoth.length
            ? withBoth.reduce((a, b) => (b.slider - b.canvasCur > a.slider - a.canvasCur ? b : a))
            : null
    };
}

const result = {};

// A. 1x 播放 2.5 s，不注入卡顿
{
    const page = await openAlpha();
    await page.getByRole('button', { name: '1x', exact: true }).click();
    await page.locator('.playback-controls button[title="播放"]').click();
    await page.waitForTimeout(2500);
    await page.locator('.playback-controls button[title="暂停"]').click();
    await page.waitForTimeout(400);
    const frames = await page.evaluate(() => window.__pb.frames);
    result.play1x = summarize(frames);
    result.play1x.convergedAfterPause = frames.at(-1);
    await page.screenshot({ path: path.join(OUT, '02-1x-paused.png') });
    await page.close();
}

// B. 5x 播放 + 注入 600 ms 主线程阻塞
{
    const page = await openAlpha();
    await page.screenshot({ path: path.join(OUT, '01-alpha-initial.png') });
    await page.getByRole('button', { name: '5x', exact: true }).click();
    await page.locator('.playback-controls button[title="播放"]').click();
    await page.waitForFunction(() => Number(document.querySelector('.playback-controls input[type=range]').value) > 0.4);
    const t0 = await page.evaluate(() => {
        const start = performance.now();
        while (performance.now() - start < 600) {
            /* 主线程阻塞 600 ms */
        }
        return performance.now();
    });
    const frames = await page.evaluate(() => window.__pb.frames);
    result.play5xStall = summarize(frames);
    result.play5xStall.stallEndedAt = t0;
    result.play5xStall.framesAroundStall = frames.slice(-8);
    await page.screenshot({ path: path.join(OUT, '03-5x-stall.png') });
    await page.waitForTimeout(1500);
    const pauseBtn = page.locator('.playback-controls button[title="暂停"]');
    if (await pauseBtn.count()) await pauseBtn.click();
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => window.__pb.frames.at(-1));
    result.play5xStall.convergedAfterPause = after;
    await page.close();
}

// C. 改「模拟时长」2 → 3 的时间窗：画布分母 vs 滑块 max
{
    const page = await openAlpha();
    const inspector = page.getByRole('button', { name: '展开实验面板' });
    if (await inspector.count()) await inspector.click();
    const paramTab = page.getByRole('button', { name: /参数调试/ });
    if (await paramTab.count()) await paramTab.click();
    const durationParam = page.getByRole('slider', { name: '模拟时长', exact: true });
    await durationParam.fill('2');
    await page.waitForFunction(() => Number(document.querySelector('.playback-controls input[type=range]').max) === 2);
    await page.waitForTimeout(600);
    const before = await page.evaluate(() => {
        const s = document.querySelector('.playback-controls input[type=range]');
        const c = window.__pb.canvas.at(-1);
        return { sliderMax: Number(s.max), canvasTotal: c?.total ?? null, canvasCur: c?.cur ?? null };
    });
    await durationParam.fill('3');
    await page.waitForTimeout(120);
    const during = await page.evaluate(() => {
        const s = document.querySelector('.playback-controls input[type=range]');
        const c = window.__pb.canvas.at(-1);
        return { sliderMax: Number(s.max), canvasTotal: c?.total ?? null, canvasCur: c?.cur ?? null };
    });
    await page.waitForTimeout(800);
    const settled = await page.evaluate(() => {
        const s = document.querySelector('.playback-controls input[type=range]');
        const c = window.__pb.canvas.at(-1);
        return { sliderMax: Number(s.max), canvasTotal: c?.total ?? null };
    });
    result.durationSwitch = { before, during, settled };
    await page.screenshot({ path: path.join(OUT, '04-duration-3.png') });
    await page.close();
}

// D. 图表游标与滑块是否同源（打开数据抽屉）
{
    const page = await openAlpha();
    const drawer = page.getByRole('button', { name: /数据|图表/ }).first();
    result.chartCursor = { opened: false };
    if (await drawer.count()) {
        await drawer.click().catch(() => {});
        await page.waitForTimeout(500);
        const labels = await page.locator('.time-label').allTextContents();
        result.chartCursor = { opened: true, labels };
    }
    await page.close();
}

fs.writeFileSync(path.join(OUT, 'frame-probe.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
