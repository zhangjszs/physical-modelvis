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
 * 读数格式（WP08 R1）：板书有两种绘制口径 ——
 *   A. 一次绘制完整读数：`t = 0.00 s`、`t = 0.00 / 3.02 s`；
 *   B. 标签与数值分两次绘制：先 `t`，同一 canvas 下一笔是 `0.00 s` / `0.00 / 3.02 s`。
 * 两种都必须识别。**每个场景至少匹配到 1 条时间读数，0 条直接 FAIL**（此前的
 * `continue` 会让 CI 在零断言下变绿 —— 那比没有门禁更糟）。
 *
 * 运行：先 `npm run build:viz` 并 `npm run preview -w visualization -- --port 4173`，
 * 再 `BASE_URL=http://localhost:4173/ node scripts/verify-playback-consistency.cjs`。
 * 环境变量：BASE_URL、BROWSER_EXECUTABLE、SMOKE_BROWSER_CHANNEL、PB_OUT（报告路径）、
 *          PB_SCENES（逗号分隔的场景名，默认四个代表场景）、PB_TOLERANCE（秒）。
 * 自测：`node scripts/verify-playback-consistency.cjs --selftest` 只跑解析/判定自测，
 *      不起浏览器；正常运行时也会先跑一遍自测（含「0 条读数必须红」）。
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

/**
 * 解析一条 canvas 文本是否为「播放时刻」读数。
 * @param {string} rawText 本次 fillText 的文本
 * @param {string|null} prevText 同一 canvas 的上一笔文本（分两次绘制时的标签）
 * @returns {{current: number, total: number|null}|null} 不是时刻读数时返回 null
 */
function classifyClockText(rawText, prevText) {
    const text = String(rawText).trim();
    // 形式 A：一次绘制完整读数
    const fullPair = /^t\s*=\s*([\d.]+)\s*\/\s*([\d.]+)\s*s$/.exec(text);
    if (fullPair) return { current: Number(fullPair[1]), total: Number(fullPair[2]) };
    const fullSingle = /^t\s*=\s*([\d.]+)\s*s$/.exec(text);
    if (fullSingle) return { current: Number(fullSingle[1]), total: null };
    // 形式 B：标签「t」与数值分两次绘制（板书的 HUD 走这条路径）
    const label = String(prevText ?? '').trim();
    if (!/^t(\s*=|:|\(s\)|\/s)?$/.test(label)) return null;
    const barePair = /^([\d.]+)\s*\/\s*([\d.]+)\s*s$/.exec(text);
    if (barePair) return { current: Number(barePair[1]), total: Number(barePair[2]) };
    const bareSingle = /^([\d.]+)\s*s$/.exec(text);
    if (bareSingle) return { current: Number(bareSingle[1]), total: null };
    return null;
}

/**
 * 覆盖判定：每个场景至少要有一条时间读数，0 条必须红。
 * 单独成函数是为了能被自测直接调用（自测构造 0 条读数并断言抛错）。
 */
function assertClockCoverage(stats, name) {
    assert.ok(
        Number(stats.clockReadings) >= 1,
        `${name}：板书时间读数为 0 条 —— 探针正则与板书绘制格式不符或板书未绘制时刻，按 FAIL 处理`
    );
}

/** 解析/判定自测：四种格式必须识别、非时刻秒值不误判、0 条读数必须红。 */
function clockParsingSelfTest() {
    const cases = [
        { text: 't = 0.00 s', prev: null, expect: { current: 0, total: null } },
        { text: 't = 1.20 / 3.00 s', prev: null, expect: { current: 1.2, total: 3 } },
        { text: '1.20 s', prev: 't', expect: { current: 1.2, total: null } },
        { text: ' 1.20 / 3.00 s', prev: 't', expect: { current: 1.2, total: 3 } },
        // 非时刻秒值：周期 T、等时点标注、无标签裸秒值都不算时刻读数
        { text: '2.016 s', prev: 'T', expect: null },
        { text: '2.016 s', prev: null, expect: null },
        { text: '等时点 0.25 s', prev: 't', expect: null }
    ];
    for (const item of cases) {
        assert.deepEqual(
            classifyClockText(item.text, item.prev),
            item.expect,
            `自测失败：${JSON.stringify(item)} 解析结果不符`
        );
    }
    // 模拟板书真实绘制序列：同一帧里还有周期 T 的秒值，只有 t 行算时刻读数
    const boardSequence = ['t', '1.20 s', 'θ', '-0.8°', 'T', '2.016 s'];
    const hits = [];
    let prev = null;
    for (const text of boardSequence) {
        const hit = classifyClockText(text, prev);
        if (hit) hits.push(hit);
        prev = text;
    }
    assert.deepEqual(hits, [{ current: 1.2, total: null }], '自测失败：板书序列里只应命中 t 行一条读数');
    assert.throws(
        () => assertClockCoverage({ clockReadings: 0 }, '自测场景'),
        /0 条/,
        '自测失败：0 条时间读数没有判红'
    );
    assert.doesNotThrow(() => assertClockCoverage({ clockReadings: 1 }, '自测场景'));
    console.log('✓ 时间读数解析自测通过（两种格式 4 种写法、非时刻秒值不误判、0 条读数必须红）');
}

/**
 * 页面内埋点：抓画布时间文本 + 每帧采样控件/图表读数。
 */

const INSTRUMENT = () => {
    window.pb = { texts: [], frames: [] };
    // 同一 canvas 的上一笔文本：板书把「t」标签与数值分两次 fillText 画出，
    // 只有紧邻标签的数值才算时刻读数（避免把 T/周期、等时点等秒值误当时刻）。
    const previousText = new WeakMap();
    const originalFillText = window.CanvasRenderingContext2D.prototype.fillText;
    window.CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
        const raw = String(text);
        const hit = window.__pbClassifyClock(raw, previousText.get(this) ?? null);
        previousText.set(this, raw);
        if (hit) window.pb.texts.push({ at: performance.now(), current: hit.current, total: hit.total });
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
    await page.addInitScript({ content: `window.__pbClassifyClock = ${classifyClockText.toString()};` });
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
    const clockReady = await page
        .waitForFunction(() => window.pb.texts.length > 0, undefined, { timeout: 4000 })
        .then(() => true)
        .catch(() => false);
    // 打开数据/图像抽屉, 让图表游标成为第四个可比对的消费者。
    const dataButton = page.getByRole('button', { name: '数据/图像', exact: true });
    let drawerOpened = false;
    let chartReady = false;
    if ((await dataButton.count()) && (await dataButton.isVisible())) {
        await dataButton.click();
        drawerOpened = true;
        chartReady = await page
            .waitForFunction(() => document.querySelectorAll('.graph-panel .time-label').length > 0, undefined, {
                timeout: 3000
            })
            .then(() => true)
            .catch(() => false);
    }
    await page.evaluate(() => window.pbStart());
    return { page, errors, clockReady, drawerOpened, chartReady };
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

function analyze(frames, stall, clockReadings) {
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
        // 画布一共匹配到多少条时间读数 —— 0 条说明探针没看到板书时刻, 必须红
        clockReadings,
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
    clockParsingSelfTest();
    // 没有场景就没有断言 —— 空列表按 FAIL 处理，不允许零断言变绿
    assert.ok(SCENES.length > 0, 'PB_SCENES 为空 —— 没有场景就没有断言，按 FAIL 处理');
    const browser = await chromium.launch({
        headless: true,
        executablePath: process.env.BROWSER_EXECUTABLE || undefined,
        ...(process.env.SMOKE_BROWSER_CHANNEL ? { channel: process.env.SMOKE_BROWSER_CHANNEL } : {}),
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    });
    const report = {
        baseUrl: BASE_URL,
        toleranceS: TOLERANCE,
        stallMs: STALL_MS,
        scenes: [],
        partials: [],
        ok: true
    };
    try {
        for (const name of SCENES) {
            const { page, errors, clockReady, drawerOpened, chartReady } = await openScene(browser, name);
            try {
                const stall = await playWithStall(page);
                const frames = await page.evaluate(() => window.pb.frames);
                const clockReadings = await page.evaluate(() => window.pb.texts.length);
                const stats = analyze(frames, stall, clockReadings);
                const entry = {
                    scene: name,
                    ...stats,
                    clockWait: clockReady,
                    drawer: { opened: drawerOpened, chartReady },
                    errors
                };
                report.scenes.push(entry);

                // 每个场景至少 1 条时间读数, 0 条直接 FAIL（不再降级为 PARTIAL 静默通过）
                assertClockCoverage(stats, name);
                assert.ok(stats.compared > 0, `${name}：播放窗口内没有可比对的同刻样本（画布读数未刷新）`);
                if (!clockReady) {
                    report.partials.push(`${name}：等待板书时间读数首现超时（后续仍匹配到读数，计时口径记 PARTIAL）`);
                }
                if (!drawerOpened) {
                    report.partials.push(`${name}：找不到「数据/图像」入口，图表游标一致性未验证`);
                } else if (!chartReady) {
                    report.partials.push(`${name}：数据抽屉已打开但图表无时间标签，图表游标一致性未验证`);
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
                } else {
                    // 该场景没有 3D 器材: 这一项无法验证, 显式记 PARTIAL 而不是静默跳过
                    report.partials.push(`${name}：无 3D 器材入口，切 3D 不丢时间未验证`);
                }
                assert.deepEqual(errors, [], `${name}：页面报错 ${errors.join(' | ')}`);
                console.log(
                    `✓ ${name}：时间读数 ${stats.clockReadings} 条，同刻最大差 ${stats.maxClockDiffS?.toFixed(3)} s，` +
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
    report.partial = report.partials.length > 0;
    fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    if (report.partials.length) {
        console.log(`PARTIAL ${report.partials.length} 项（不影响退出码，明细见报告 ${OUT}）：`);
        report.partials.forEach(item => console.log(`  … ${item}`));
    }
    if (!report.ok) {
        console.error(`播放一致性探针失败，报告：${OUT}`);
        process.exitCode = 1;
    } else {
        console.log(`播放一致性探针通过，报告：${OUT}`);
    }
}

if (process.argv.includes('--selftest')) {
    clockParsingSelfTest();
} else {
    main().catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
}
