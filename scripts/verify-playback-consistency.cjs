/**
 * 播放一致性探针：同一时刻的四个时间消费者必须给出同一个时刻。
 *
 * 背景：α 散射曾出现「画布 2.40 s / 控件 3.00 s，暂停后才一致」。原因是
 *   ① 画布读的是上一次 React 提交缓存的 currentTimeRef，控件与图表读 store；
 *   ② legacy rAF 循环按真实间隔推进且未钳制，长帧一次跳 0.6 s。
 * 本探针在播放中逐帧采样，并在播放中途注入 600 ms 主线程阻塞，验证：
 *   1. 画布读数与控件滑块同刻一致（1x，容差 PLAYBACK_TOLERANCE_S）；
 *   2. 画布显示的总时长与滑块 max 同源（单一时长口径）；
 *   3. 暂停后画布、控件、图表游标三者一致；
 *   4. 切到 3D 器材后时间轴不丢时间。
 *
 * 运行：先 `npm run build:viz` 并 `npm run preview -w visualization -- --port 4173`，
 * 再 `BASE_URL=http://localhost:4173/ node scripts/verify-playback-consistency.cjs`。
 * 环境变量：BASE_URL、BROWSER_EXECUTABLE、SMOKE_BROWSER_CHANNEL、PB_OUT（报告路径）、
 *          PB_SCENES（逗号分隔的场景名，默认四个代表场景）、PB_TOLERANCE（秒）。
 */
/* global window, performance */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL || 'http://localhost:4173/';
const OUT = process.env.PB_OUT || 'playback-consistency.json';
// 0.08 s ≈ 5 帧 @60 Hz: 覆盖画布重绘间隔造成的采样滞后, 仍能抓住 0.5 s 级的时间源分叉。
const TOLERANCE = Number(process.env.PB_TOLERANCE || 0.08);
const STALL_MS = 600;
const SCENES = (process.env.PB_SCENES || 'α 粒子散射实验,单摆 (简谐运动),抛体运动 (平抛+斜抛),碰撞')
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);

/** 页面内埋点：抓画布时间文本 + 每帧采样控件/图表读数。 */
const INSTRUMENT = () => {
    window.pb = { texts: [], frames: [] };
    const originalFillText = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        const raw = String(text);
        const pair = /^t = ([\d.]+) \/ ([\d.]+) s$/.exec(raw);
        if (pair) {
            window.pb.texts.push({ at: performance.now(), current: Number(pair[1]), total: Number(pair[2]) });
        } else {
            const single = /^t = ([\d.]+) s$/.exec(raw);
            if (single) window.pb.texts.push({ at: performance.now(), current: Number(single[1]), total: null });
        }
        return originalFillText.call(this, text, ...args);
    };
    window.pbStart = () => {
        const tick = () => {
            const slider = document.querySelector('.playback-controls input[type=range]');
            const canvasText = window.pb.texts.at(-1);
            // 图表游标的文字可能是"此时刻无观测数据", 只保留可解析的时刻。
            const chartLabels = [...document.querySelectorAll('.graph-panel .time-label')]
                .map(el => Number.parseFloat(el.textContent))
                .filter(value => Number.isFinite(value));
            window.pb.frames.push({
                at: performance.now(),
                slider: slider ? Number(slider.value) : null,
                max: slider ? Number(slider.max) : null,
                disabled: slider ? slider.disabled : null,
                canvasCurrent: canvasText ? canvasText.current : null,
                canvasTotal: canvasText ? canvasText.total : null,
                canvasAgeMs: canvasText ? performance.now() - canvasText.at : null,
                chartCurrent: chartLabels.length ? chartLabels[0] : null
            });
            if (window.pb.frames.length > 6000) window.pb.frames.splice(0, 3000);
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    };
};

async function openScene(browser, name) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(INSTRUMENT);
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene span:first-child').first().waitFor({ state: 'attached' });
    const found = await page.locator('.directory-scene').evaluateAll((elements, target) => {
        const element = elements.find(candidate => candidate.querySelector('span')?.textContent.trim() === target);
        if (!element) return false;
        element.click();
        return true;
    }, name);
    assert.ok(found, `教材目录里找不到场景：${name}`);
    await page.locator('.stage-heading h2').filter({ hasText: name }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.playback-controls input[type=range]').length > 0);
    const two = page.getByRole('button', { name: /2D 板书/ });
    if (await two.count()) await two.click();
    await page.waitForFunction(() => window.pb.texts.length > 0, undefined, { timeout: 4000 }).catch(() => {});
    // 打开数据/图像抽屉, 让图表游标成为第四个可比对的消费者。
    const dataButton = page.getByRole('button', { name: '数据/图像', exact: true });
    if ((await dataButton.count()) && (await dataButton.isVisible())) {
        await dataButton.click();
        await page
            .waitForFunction(() => document.querySelectorAll('.graph-panel .time-label').length > 0, undefined, {
                timeout: 3000
            })
            .catch(() => {});
    }
    await page.evaluate(() => window.pbStart());
    return { page, errors };
}

/** 播放 1x 并在中途注入 600 ms 主线程阻塞。 */
async function playWithStall(page) {
    const oneX = page.getByRole('button', { name: '1x', exact: true });
    if (await oneX.count()) await oneX.click();
    await page.locator('.playback-controls button[title="播放"]').click();
    await page.waitForFunction(
        () => Number(document.querySelector('.playback-controls input[type=range]').value) > 0.15
    );
    const stall = await page.evaluate(ms => {
        const startedAt = performance.now();
        while (performance.now() - startedAt < ms) {
            /* 阻塞主线程，制造一次超长 rAF 间隔 */
        }
        return { startedAt, endedAt: performance.now() };
    }, STALL_MS);
    await page.waitForTimeout(700);
    const pauseButton = page.locator('.playback-controls button[title="暂停"]');
    if (await pauseButton.count()) await pauseButton.click();
    await page.waitForTimeout(350);
    return stall;
}

function analyze(frames, stall) {
    const fresh = frames.filter(
        frame =>
            frame.slider !== null &&
            frame.canvasCurrent !== null &&
            frame.canvasAgeMs !== null &&
            frame.canvasAgeMs < 60
    );
    const afterStall = fresh.filter(frame => frame.at >= stall.endedAt - 4);
    const diffs = afterStall.map(frame => Math.abs(frame.slider - frame.canvasCurrent));
    const totals = fresh
        .filter(frame => frame.canvasTotal !== null && frame.max !== null)
        .map(frame => Math.abs(frame.canvasTotal - frame.max));
    const chartDiffs = frames
        .filter(frame => frame.chartCurrent !== null && frame.slider !== null)
        .map(frame => Math.abs(frame.chartCurrent - frame.slider));
    return {
        samples: frames.length,
        compared: afterStall.length,
        maxClockDiffS: diffs.length ? Math.max(...diffs) : null,
        maxTotalDiffS: totals.length ? Math.max(...totals) : null,
        maxChartDiffS: chartDiffs.length ? Math.max(...chartDiffs) : null,
        worst: afterStall.length
            ? afterStall.reduce((a, b) =>
                  Math.abs(b.slider - b.canvasCurrent) > Math.abs(a.slider - a.canvasCurrent) ? b : a
              )
            : null,
        last: frames.at(-1)
    };
}

async function main() {
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const report = { baseUrl: BASE_URL, toleranceS: TOLERANCE, stallMs: STALL_MS, scenes: [], ok: true };
    try {
        for (const name of SCENES) {
            const { page, errors } = await openScene(browser, name);
            try {
                const stall = await playWithStall(page);
                const frames = await page.evaluate(() => window.pb.frames);
                const stats = analyze(frames, stall);
                const entry = { scene: name, ...stats, errors };
                report.scenes.push(entry);

                if (stats.compared === 0) {
                    // 该场景板书没有时间读数: 如实记为 PARTIAL, 不冒充通过。
                    entry.skipped = 'no-canvas-clock';
                    report.partial = true;
                    console.log(`… ${name}：板书无时间读数，仅验证控件与图表（PARTIAL）`);
                    assert.deepEqual(errors, [], `${name}：页面报错 ${errors.join(' | ')}`);
                    continue;
                }
                assert.ok(
                    stats.maxClockDiffS !== null && stats.maxClockDiffS <= TOLERANCE,
                    `${name}：画布与控件同刻时间不一致，最大差 ${stats.maxClockDiffS?.toFixed(3)} s > ${TOLERANCE} s`
                );
                // 只有板书同时给出总时长时才校验这一项；单值读数不参与总时长对比。
                if (stats.maxTotalDiffS !== null) {
                    assert.ok(
                        stats.maxTotalDiffS <= 0.005,
                        `${name}：画布总时长与滑块 max 不同源，最大差 ${stats.maxTotalDiffS}`
                    );
                }
                if (stats.maxChartDiffS !== null) {
                    assert.ok(
                        stats.maxChartDiffS <= 0.02,
                        `${name}：图表游标与控件时间不一致，最大差 ${stats.maxChartDiffS.toFixed(3)} s`
                    );
                }
                const last = stats.last;
                assert.ok(
                    last && Math.abs(last.slider - last.canvasCurrent) <= 0.02,
                    `${name}：暂停后画布与控件仍不一致 ${JSON.stringify(last)}`
                );
                // 3D 器材切换不丢时间
                const three = page.getByRole('button', { name: /3D 器材/ });
                if (await three.count()) {
                    const before = await page.locator('.playback-controls input[type=range]').inputValue();
                    await three.click();
                    await page.waitForFunction(() => document.querySelectorAll('.equipment-loading').length === 0);
                    await page.waitForTimeout(400);
                    const after = await page.locator('.playback-controls input[type=range]').inputValue();
                    entry.time3D = { before: Number(before), after: Number(after) };
                    assert.ok(Math.abs(Number(before) - Number(after)) <= 0.02, `${name}：切 3D 后时间漂移`);
                }
                assert.deepEqual(errors, [], `${name}：页面报错 ${errors.join(' | ')}`);
                console.log(
                    `✓ ${name}：同刻最大差 ${stats.maxClockDiffS?.toFixed(3)} s，` +
                        `总时长差 ${stats.maxTotalDiffS ?? 'n/a'}，暂停一致 ${last.canvasCurrent} / ${last.slider}`
                );
            } catch (error) {
                report.ok = false;
                console.error(`✗ ${name}：${error.message}`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
    fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    if (!report.ok) {
        console.error(`播放一致性探针失败，报告：${OUT}`);
        process.exitCode = 1;
    } else {
        console.log(`播放一致性探针通过，报告：${OUT}`);
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
