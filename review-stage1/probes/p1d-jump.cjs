/** 跳跃检测: 8 ms 定时采样滑块时间, 计算每次 ±Δwall 对应的时间推进。 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

const SAMPLER = () => {
    window.__s = [];
    window.__startSampler = () => {
        const slider = () => document.querySelector('.playback-controls input[type=range]');
        const id = setInterval(() => {
            const el = slider();
            if (!el) return;
            window.__s.push({ at: performance.now(), v: Number(el.value), playing: true });
        }, 8);
        window.__stopSampler = () => clearInterval(id);
    };
};

(async () => {
    const browser = await L.launch();
    const port = process.env.TARGET_PORT || '4173';
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(SAMPLER);
    await page.goto(`http://localhost:${port}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene').first().waitFor({ state: 'attached', timeout: 60000 });
    await L.openScene(page, 'α 粒子散射实验');
    await L.setMode(page, '2d');
    await page.evaluate(() => window.__startSampler());
    await page.waitForTimeout(300);
    await page.locator('.playback-controls button[title="播放"]').click();
    await page.waitForTimeout(500);
    const stall = await page.evaluate(() => {
        const s = performance.now();
        while (performance.now() - s < 600) {}
        return { start: s, end: performance.now() };
    });
    await page.waitForTimeout(1000);
    const paused = await page.locator('.playback-controls button[title="暂停"]').count();
    if (paused) await page.locator('.playback-controls button[title="暂停"]').click();
    await page.waitForTimeout(200);
    const series = await page.evaluate(() => {
        window.__stopSampler();
        return window.__s;
    });
    await browser.close();

    const rows = [];
    for (let i = 1; i < series.length; i++) {
        const dWall = series[i].at - series[i - 1].at;
        const dT = series[i].v - series[i - 1].v;
        if (dT > 0.08 || dWall > 120)
            rows.push({
                at: Math.round(series[i].at),
                dWallMs: Math.round(dWall),
                dT: Number(dT.toFixed(3)),
                v: series[i].v
            });
    }
    const out = {
        port,
        stall,
        samples: series.length,
        spanMs: series.length ? Math.round(series.at(-1).at - series[0].at) : 0,
        finalTime: series.length ? series.at(-1).v : null,
        suspicious: rows
    };
    const f = path.join(L.EVIDENCE, 'data', `jump-${port}.json`);
    fs.writeFileSync(f, JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out, null, 2));
})().catch(e => {
    console.error(e);
    process.exitCode = 1;
});
