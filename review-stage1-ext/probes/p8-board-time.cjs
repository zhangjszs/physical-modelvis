/** Delta 复核: 匀强磁场 / 电磁复合场 板书 t 行单步精度 (浏览器证据)。 */
const fs = require('node:fs');
const L = require('/workspace/physical-modelvis-8wowb7yy/review-stage1-ext/probes/lib.cjs');

const OUT = '/workspace/physical-modelvis-8wowb7yy/review-stage1-ext/data/delta-board-time.json';
const results = [];

(async () => {
    const browser = await L.launch();
    const { page } = await L.newPage(browser);
    for (const name of ['匀强磁场', '电磁复合场']) {
        await L.openScene(page, name);
        await L.setMode(page, '2d');
        await page.waitForTimeout(600);
        const textsAt = async since => {
            const texts = await page.evaluate(
                ms => window.__pb.texts.filter(t => t.at >= ms).map(t => t.text),
                since
            );
            return [...new Set(texts.filter(t => /^t = .* s$/.test(t)))];
        };
        const rec = { name, controls0: await L.controls(page), t0: await textsAt(0), steps: [] };
        await L.stageShot(page, `evidence/delta/${name}-step0.png`);
        for (let i = 1; i <= 2; i++) {
            const since = await page.evaluate(() => performance.now());
            await page.locator('.playback-buttons button[title="前进一步"]').click();
            await page.waitForTimeout(500);
            const c = await L.controls(page);
            rec.steps.push({ i, slider: c.slider, labels: c.labels, aria: c.ariaText, canvasT: await textsAt(since) });
            await L.stageShot(page, `evidence/delta/${name}-step${i}.png`);
        }
        results.push(rec);
        console.log(name, JSON.stringify(rec.steps));
    }
    await browser.close();
    fs.writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 1));
})().catch(e => {
    console.error('FATAL', e.stack || e.message);
    process.exitCode = 1;
});
