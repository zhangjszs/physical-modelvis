/** 收尾核查: 演示场景"模拟时长"参数是否仍影响时间轴; 平抛 1x vs 5x 同一时刻画面文本是否一致。 */
const L = require('./lib.cjs');

(async () => {
    const browser = await L.launch();
    const { page } = await L.newPage(browser);
    const out = {};

    await L.openScene(page, '全息照相 (干涉记录)');
    await L.setMode(page, '2d');
    out.hologram = { before: await L.controls(page) };
    await L.setParam(page, '模拟时长', 3);
    await page.waitForTimeout(900);
    out.hologram.after = await L.controls(page);
    await L.shot(page, 'evidence/scenes/hologram-duration3.png');

    await L.openScene(page, '抛体运动 (平抛+斜抛)');
    await L.setMode(page, '2d');
    await L.seek(page, 0.8);
    const t1 = await L.canvasTexts(page);
    await page.locator('.playback-controls button', { hasText: '5x' }).first().click();
    await page.waitForTimeout(200);
    await L.seek(page, 0.8);
    const t5 = await L.canvasTexts(page);
    out.projectile = { at1x: t1, at5x: t5, identical: JSON.stringify(t1) === JSON.stringify(t5) };
    await L.shot(page, 'evidence/wp03/projectile-5x-t0.8.png');

    await browser.close();
    console.log(JSON.stringify(out, null, 1).slice(0, 2500));
})().catch(e => {
    console.error('FATAL', e);
    process.exitCode = 1;
});
