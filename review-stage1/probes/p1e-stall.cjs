/** 判定 α 散射是否走托管时间轴 (单步步长), 并量化 600 ms 长任务后的时间推进。 */
const L = require('./lib.cjs');

(async () => {
    const browser = await L.launch();
    const { page } = await L.newPage(browser);
    await L.openScene(page, 'α 粒子散射实验');
    await L.setMode(page, '2d');
    console.error('opened');

    // 单步步长: 托管=引擎采样间隔(0.25s), 旧路径=首轨点间隔(0.05s)
    const s0 = (await L.controls(page)).slider;
    await page.locator('.playback-buttons button[title="前进一步"]').click();
    await page.waitForTimeout(150);
    const s1 = (await L.controls(page)).slider;
    await page.locator('.playback-buttons button[title="前进一步"]').click();
    await page.waitForTimeout(150);
    const s2 = (await L.controls(page)).slider;
    console.log('STEP', { s0, s1, s2, step1: s1 - s0, step2: s2 - s1 });

    // 3 轮: 播放 → 阻塞 600 ms → 再播放 700 ms → 暂停
    const rounds = [];
    for (let i = 0; i < 3; i++) {
        await page.locator('.playback-controls button[title="重置"]').click();
        await page.waitForTimeout(200);
        const wallStart = Date.now();
        await page.locator('.playback-controls button[title="播放"]').click();
        await page.waitForTimeout(400);
        const before = await page.evaluate(() => ({
            at: performance.now(),
            v: Number(document.querySelector('.playback-controls input[type=range]').value)
        }));
        await page.evaluate(() => {
            const s = performance.now();
            while (performance.now() - s < 600) {}
        });
        const afterStall = await page.evaluate(() => ({
            at: performance.now(),
            v: Number(document.querySelector('.playback-controls input[type=range]').value)
        }));
        await page.waitForTimeout(700);
        const beforePause = await page.evaluate(() => ({
            at: performance.now(),
            v: Number(document.querySelector('.playback-controls input[type=range]').value)
        }));
        await page.locator('.playback-controls button[title="暂停"]').click();
        await page.waitForTimeout(250);
        const afterPause = await page.evaluate(() => ({
            at: performance.now(),
            v: Number(document.querySelector('.playback-controls input[type=range]').value)
        }));
        const wallEnd = Date.now();
        rounds.push({
            wallPlaybackMs: wallEnd - wallStart,
            stall: afterStall.at - before.at,
            dT_stall: afterStall.v - before.v,
            dT_after: beforePause.v - afterStall.v,
            wallAfterStall: beforePause.at - afterStall.at,
            totalT: afterPause.v,
            ratio: afterPause.v / ((afterPause.at - before.at) / 1000 + before.v)
        });
        console.log('ROUND', i, JSON.stringify(rounds[i]));
    }
    await browser.close();
    console.log('DONE');
})().catch(e => {
    console.error('FATAL', e.message);
    process.exitCode = 1;
});
