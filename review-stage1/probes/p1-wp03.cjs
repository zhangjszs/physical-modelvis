/**
 * WP03 验收探针 (独立实现, 不复用开发脚本):
 *  A. α 散射 1x 播放 + 600 ms 主线程阻塞 → 画布/滑块/图表 同刻对比; 暂停收敛
 *  B. seek 后三者一致
 *  C. 变速不改变物理结果 (同一时刻画布文本集合比对)
 *  D. 后台标签恢复不跳跃 (visibilityState 受控)
 *  E. 高频改参不出现旧结果覆盖
 *  F. 2D/3D 切换保持进度
 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

const OUT = path.join(L.EVIDENCE, 'data', 'wp03.json');
L.ensureDir(path.dirname(OUT));

const result = { generatedAt: new Date().toISOString(), baseUrl: L.BASE, cases: {} };

function stats(frames) {
    const withCanvas = frames.filter(
        f => f.slider !== null && (f.canvasCur ?? null) !== null && (f.canvasAgeMs ?? 0) < 60
    );
    const diffs = withCanvas.map(f => Math.abs(f.canvasCur - f.slider));
    const chartDiffs = frames.filter(f => f.chart !== null && f.slider !== null).map(f => Math.abs(f.chart - f.slider));
    return {
        frames: frames.length,
        compared: withCanvas.length,
        maxClockDiffS: diffs.length ? Math.max(...diffs) : null,
        maxChartDiffS: chartDiffs.length ? Math.max(...chartDiffs) : null,
        worst: withCanvas.length
            ? withCanvas.reduce((a, b) => (Math.abs(b.canvasCur - b.slider) > Math.abs(a.canvasCur - a.slider) ? b : a))
            : null
    };
}

/** 从 frames 里补上"最近一次画布时间读数", 并计算其年龄 */
function attachCanvas(frames, texts) {
    const parsed = [];
    for (const t of texts) {
        let m = /^t = ([\d.]+) \/ ([\d.]+) s$/.exec(t.text);
        if (m) parsed.push({ at: t.at, cur: Number(m[1]), total: Number(m[2]), fmt: 'full' });
        else if ((m = /^([\d.]+) \/ ([\d.]+) s$/.exec(t.text)))
            parsed.push({ at: t.at, cur: Number(m[1]), total: Number(m[2]), fmt: 'bare' });
    }
    parsed.sort((a, b) => a.at - b.at);
    let k = 0;
    let last = null;
    for (const f of frames) {
        while (k < parsed.length && parsed[k].at <= f.at) last = parsed[k++];
        f.canvasCur = last ? last.cur : null;
        f.canvasTotal = last ? last.total : null;
        f.canvasAgeMs = last ? f.at - last.at : null;
        f.canvasFmt = last ? last.fmt : null;
    }
    return frames;
}

async function runCase(name, browser, fn) {
    const { page, errors } = await L.newPage(browser);
    try {
        const r = await fn(page, errors);
        result.cases[name] = { ...r, errors };
        console.log(`[${name}]`, JSON.stringify(r).slice(0, 400));
    } catch (e) {
        result.cases[name] = { fatal: String(e).slice(0, 500), errors };
        console.error(`[${name}] FATAL`, e.message);
    } finally {
        await page.close();
    }
}

(async () => {
    const browser = await L.launch();

    // ---------- A + B + C + F: α 散射 ----------
    await runCase('alpha-scattering', browser, async (page, errors) => {
        await L.openScene(page, 'α 粒子散射实验');
        await L.setMode(page, '2d');
        const dataBtn = page.locator('.stage-actions button', { hasText: '数据/图像' });
        if (await dataBtn.count()) {
            await dataBtn.first().click();
            await page.waitForTimeout(500);
        }
        const before = await L.controls(page);
        await page.locator('.playback-controls button[title="播放"]').click();
        await page.waitForFunction(
            () => Number(document.querySelector('.playback-controls input[type=range]').value) > 0.2,
            undefined,
            { timeout: 15000 }
        );
        const mark = await page.evaluate(() => performance.now());
        // 注入 600 ms 阻塞
        const stall = await page.evaluate(ms => {
            const t0 = performance.now();
            while (performance.now() - t0 < ms) {
                /* block */
            }
            return { start: t0, end: performance.now() };
        }, 600);
        await L.stageShot(page, 'evidence/wp03/alpha-stall-after.png');
        await page.waitForTimeout(900);
        await page.locator('.playback-controls button[title="暂停"]').click();
        await page.waitForTimeout(420);
        const paused = await L.controls(page);
        await L.shot(page, 'evidence/wp03/alpha-paused.png');
        const frames = await page.evaluate(() => window.__pb.frames);
        const texts = await page.evaluate(() => window.__pb.texts);
        attachCanvas(frames, texts);
        const after = frames.filter(f => f.at >= mark);
        const during = after.filter(f => f.at < stall.end);
        const postStall = after.filter(f => f.at >= stall.end - 4 && f.playing !== false);
        const s = stats(postStall);
        // 暂停后收敛
        const last = frames.at(-1);
        // seek
        await L.seek(page, 2.5);
        const seeked = await L.controls(page);
        const seekTexts = await L.canvasTexts(page);
        await L.shot(page, 'evidence/wp03/alpha-seek-2.5.png');
        // 变速物理不变: 同一时刻画布文本
        await L.seek(page, 1.5);
        const textsAt1 = await L.canvasTexts(page);
        await page.locator('.playback-controls button', { hasText: '5x' }).first().click();
        await page.waitForTimeout(250);
        await L.seek(page, 1.5);
        const textsAt5 = await L.canvasTexts(page);
        // 2D/3D
        const before3d = await L.controls(page);
        const has3d = await L.setMode(page, '3d');
        await page.waitForTimeout(1200);
        const after3d = await L.controls(page);
        await L.shot(page, 'evidence/wp03/alpha-3d.png');
        await L.setMode(page, '2d');
        await page.waitForTimeout(500);
        const back2d = await L.controls(page);
        return {
            initial: before,
            stall,
            duringStallFrames: during.length,
            postStall: {
                compared: s.compared,
                maxClockDiffS: s.maxClockDiffS,
                maxChartDiffS: s.maxChartDiffS,
                worst: s.worst
            },
            paused: {
                slider: paused.slider,
                labels: paused.labels,
                lastFrame: last && {
                    slider: last.slider,
                    canvasCur: last.canvasCur,
                    chart: last.chart,
                    ageMs: last.canvasAgeMs
                },
                converged: last ? Math.abs((last.slider ?? -1) - (last.canvasCur ?? -2)) : null
            },
            seek: { slider: seeked.slider, labels: seeked.labels, canvasTextsSeen: seekTexts.filter(t => /s$/.test(t)).slice(-3) },
            speedInvariance: {
                sameAt1x: textsAt1,
                sameAt5x: textsAt5,
                identical: JSON.stringify(textsAt1) === JSON.stringify(textsAt5)
            },
            modeSwitch: {
                has3d,
                before: { slider: before3d.slider, max: before3d.max },
                after3d: { slider: after3d.slider, max: after3d.max },
                back2d: { slider: back2d.slider, max: back2d.max }
            },
            notes: before.notes
        };
    });

    // ---------- D: 后台标签恢复 ----------
    await runCase('background-restore', browser, async page => {
        await L.openScene(page, 'α 粒子散射实验');
        await L.setMode(page, '2d');
        await page.locator('.playback-controls button[title="播放"]').click();
        await page.waitForTimeout(500);
        const playing = await L.controls(page);
        // 模拟切后台: visibilityState=hidden + visibilitychange
        await page.evaluate(() => {
            window.__vis = 'hidden';
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForTimeout(700);
        const hidden1 = await L.controls(page);
        await page.waitForTimeout(700);
        const hidden2 = await L.controls(page);
        // 隐藏期间再阻塞 2 s, 模拟后台定时器停摆后的长间隔
        await page.evaluate(() => {
            const t0 = performance.now();
            while (performance.now() - t0 < 2000) {
                /* block */
            }
        });
        await page.evaluate(() => {
            window.__vis = 'visible';
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await page.waitForTimeout(600);
        const visible = await L.controls(page);
        // 恢复后重新播放, 时间应从冻结处继续而不是跳跃
        await page.locator('.playback-controls button[title="播放"]').click();
        await page.waitForTimeout(800);
        const resumed = await L.controls(page);
        await L.shot(page, 'evidence/wp03/background-resume.png');
        return { playing, hidden1, hidden2, visible, resumed };
    });

    // ---------- E: 高频改参 ----------
    await runCase('rapid-params', browser, async page => {
        await L.openScene(page, 'α 粒子散射实验');
        await L.setMode(page, '2d');
        const start = await L.controls(page);
        const seq = [9, 3, 7, 2];
        for (const v of seq) {
            await L.setParam(page, '模拟时长', v);
            await page.waitForTimeout(60);
        }
        await page.waitForTimeout(1200);
        const finalControls = await L.controls(page);
        const texts = await L.canvasTexts(page);
        const canvasClock = texts.filter(t => /^t = /.test(t)).slice(-2);
        await L.shot(page, 'evidence/wp03/rapid-params.png');
        // 再反向: 2 → 10 之后立刻 seek 到 9, 检查是否被旧结果拉回
        await L.setParam(page, '模拟时长', 10);
        await page.waitForTimeout(900);
        await L.seek(page, 9);
        const afterSeek = await L.controls(page);
        return {
            start: { max: start.max, labels: start.labels },
            seq,
            final: { max: finalControls.max, labels: finalControls.labels, slider: finalControls.slider, canvasClock },
            afterSeek: { slider: afterSeek.slider, max: afterSeek.max, labels: afterSeek.labels }
        };
    });

    // ---------- F2: 平抛 (专用托管场景) 2D/3D + 同刻 ----------
    await runCase('projectile', browser, async (page, errors) => {
        await L.openScene(page, '抛体运动 (平抛+斜抛)');
        await L.setMode(page, '2d');
        const dataBtn = page.locator('.stage-actions button', { hasText: '数据/图像' });
        if (await dataBtn.count()) {
            await dataBtn.first().click();
            await page.waitForTimeout(400);
        }
        const c0 = await L.controls(page);
        await page.locator('.playback-controls button[title="播放"]').click();
        await page.waitForTimeout(700);
        await page.evaluate(() => {
            const t0 = performance.now();
            while (performance.now() - t0 < 600) {
                /* block */
            }
        });
        await page.waitForTimeout(800);
        const frames = attachCanvas(
            await page.evaluate(() => window.__pb.frames),
            await page.evaluate(() => window.__pb.texts)
        );
        const s = stats(frames.slice(-160));
        await page.locator('.playback-controls button[title="暂停"]').click();
        await page.waitForTimeout(350);
        const paused = await L.controls(page);
        await L.shot(page, 'evidence/wp03/projectile-paused.png');
        const t1 = await page.evaluate(() => Number(document.querySelector('.playback-controls input[type=range]').value));
        const has3d = await L.setMode(page, '3d');
        await page.waitForTimeout(1500);
        const after3d = await L.controls(page);
        await L.shot(page, 'evidence/wp03/projectile-3d.png');
        return {
            initial: c0,
            playback: s,
            paused: { slider: paused.slider, labels: paused.labels },
            timeBefore3d: t1,
            has3d,
            after3d: { slider: after3d.slider, max: after3d.max }
        };
    });

    await browser.close();
    fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
    console.log('WROTE', OUT);
})().catch(e => {
    console.error(e);
    process.exitCode = 1;
});
