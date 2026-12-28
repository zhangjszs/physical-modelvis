/** 诊断: 打印 α 散射播放期间逐帧 slider / 画布时间文本 / 图表, 观察 stall 前后真实推进。 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

(async () => {
    const browser = await L.launch();
    const out = {};
    for (const scene of ['α 粒子散射实验', '抛体运动 (平抛+斜抛)']) {
        const { page, errors } = await L.newPage(browser);
        await L.openScene(page, scene);
        await L.setMode(page, '2d');
        const dataBtn = page.locator('.stage-actions button', { hasText: '数据/图像' });
        if (await dataBtn.count()) {
            await dataBtn.first().click();
            await page.waitForTimeout(400);
        }
        await page.locator('.playback-controls button[title="播放"]').click();
        const t0 = await page.evaluate(() => performance.now());
        await page.waitForTimeout(400);
        const stall = await page.evaluate(ms => {
            const s = performance.now();
            while (performance.now() - s < ms) {
                /* block */
            }
            return { start: s, end: performance.now() };
        }, 600);
        await page.waitForTimeout(1200);
        await page.locator('.playback-controls button[title="暂停"]').click();
        await page.waitForTimeout(400);
        const frames = await page.evaluate(() => window.__pb.frames);
        const texts = await page.evaluate(() => window.__pb.texts);
        out[scene] = {
            t0,
            stall,
            errors,
            frames: frames.filter(f => f.at >= t0 - 50),
            clockTexts: texts
                .filter(t => /s\s*$/.test(t.text) && /[\d.]+\s*\/\s*[\d.]+/.test(t.text))
                .filter(t => t.at >= t0 - 50)
                .map(t => ({ at: Math.round(t.at), id: t.id, size: t.size, text: t.text }))
        };
        console.log(scene, 'frames', out[scene].frames.length, 'texts', out[scene].clockTexts.length);
        await page.close();
    }
    await browser.close();
    const f = path.join(L.EVIDENCE, 'data', 'wp03-debug.json');
    fs.writeFileSync(f, JSON.stringify(out, null, 2));
    console.log('WROTE', f);
})().catch(e => {
    console.error(e);
    process.exitCode = 1;
});
