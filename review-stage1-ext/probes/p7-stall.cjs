/** 复审: 600 ms 主线程阻塞后的单帧时间推进上限 (多轮, α 散射 + 单摆)。 */
const fs = require('node:fs');
const L = require('./lib.cjs');

const OUT = '/workspace/physical-modelvis-8wowb7yy/review-stage1-ext/data/stall.json';

async function runScene(page, name, rounds) {
    await L.openScene(page, name);
    await L.setMode(page, '2d');
    await page.waitForTimeout(400);
    const out = [];
    for (let i = 0; i < rounds; i++) {
        await page.locator('.playback-controls button[title="重置"]').click();
        await page.waitForTimeout(200);
        await page.evaluate(() => {
            window.__pb.frames = [];
        });
        await page.locator('.playback-controls button[title="播放"]').click();
        await page.waitForTimeout(450);
        const at = await page.evaluate(() => performance.now());
        await page.evaluate(() => {
            const s = performance.now();
            while (performance.now() - s < 600) {}
        });
        await page.waitForTimeout(900);
        await page.locator('.playback-controls button[title="暂停"]').click();
        await page.waitForTimeout(200);
        const frames = await page.evaluate(
            since =>
                window.__pb.frames
                    .filter(f => f.at >= since && f.slider != null)
                    .map(f => ({ at: +f.at.toFixed(1), v: f.slider })),
            at
        );
        let maxStep = 0,
            maxPair = null,
            over100 = 0;
        for (let k = 1; k < frames.length; k++) {
            const dv = frames[k].v - frames[k - 1].v;
            if (dv > maxStep) {
                maxStep = dv;
                maxPair = [frames[k - 1], frames[k]];
            }
            if (dv > 0.1 + 2e-3) over100++;
        }
        out.push({
            round: i,
            frames: frames.length,
            maxSingleFrameStep: +maxStep.toFixed(4),
            over100msFrames: over100,
            maxPair,
            finalTime: frames.at(-1)?.v ?? null
        });
        console.log(name, 'round', i, JSON.stringify(out.at(-1)));
    }
    return out;
}

(async () => {
    const browser = await L.launch();
    const { page } = await L.newPage(browser);
    const alpha = await runScene(page, 'α 粒子散射实验', 5);
    await L.stageShot(page, 'evidence/stall/alpha-after-stall.png');
    const pend = await runScene(page, '单摆 (简谐运动)', 3);
    await L.stageShot(page, 'evidence/stall/pendulum-after-stall.png');
    await browser.close();
    const all = [...alpha, ...pend];
    const summary = {
        alpha,
        pendulum: pend,
        overallMaxSingleFrameStep: Math.max(...all.map(r => r.maxSingleFrameStep)),
        anyOver100ms: all.some(r => r.over100msFrames > 0)
    };
    fs.writeFileSync(OUT, JSON.stringify(summary, null, 1));
    console.log('SUMMARY', JSON.stringify({ overallMaxSingleFrameStep: summary.overallMaxSingleFrameStep, anyOver100ms: summary.anyOver100ms }));
})().catch(e => {
    console.error('FATAL', e.stack || e.message);
    process.exitCode = 1;
});
