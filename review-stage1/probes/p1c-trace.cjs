/** 追踪: 记录滑块 value 写入时刻 + rAF 时刻, 定位 stall 后一次 0.6 s 跳变的来源。 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

const TRACE = () => {
    window.__tr = { sliderWrites: [], rafs: [], notes: [] };
    const proto = window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    Object.defineProperty(proto, 'value', {
        configurable: true,
        get() {
            return desc.get.call(this);
        },
        set(v) {
            try {
                if (this.type === 'range' && this.closest('.playback-controls')) {
                    window.__tr.sliderWrites.push({ at: performance.now(), v: String(v), max: this.max });
                }
            } catch {
                /* noop */
            }
            return desc.set.call(this, v);
        }
    });
    const raf = window.requestAnimationFrame;
    window.requestAnimationFrame = function (cb) {
        return raf.call(window, ts => {
            window.__tr.rafs.push({ at: performance.now(), ts });
            if (window.__tr.rafs.length > 4000) window.__tr.rafs.splice(0, 2000);
            return cb(ts);
        });
    };
};

(async () => {
    const browser = await L.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(TRACE);
    await page.goto(L.BASE, { waitUntil: 'domcontentloaded' });
    await page.locator('.directory-scene').first().waitFor({ state: 'attached', timeout: 60000 });
    await L.openScene(page, 'α 粒子散射实验');
    await L.setMode(page, '2d');
    await page.locator('.playback-controls button[title="播放"]').click();
    await page.waitForTimeout(600);
    const stall = await page.evaluate(() => {
        const s = performance.now();
        while (performance.now() - s < 600) {}
        return { start: s, end: performance.now() };
    });
    await page.waitForTimeout(1000);
    await page.locator('.playback-controls button[title="暂停"]').click();
    await page.waitForTimeout(300);
    const data = await page.evaluate(() => window.__tr);
    await browser.close();
    const f = path.join(L.EVIDENCE, 'data', 'wp03-trace.json');
    fs.writeFileSync(f, JSON.stringify({ stall, ...data }, null, 2));
    console.log('stall', stall, 'writes', data.sliderWrites.length, 'rafs', data.rafs.length);
    // 打印 stall 前后 +/- 400ms 的滑块写入
    const lo = stall.start - 400,
        hi = stall.end + 500;
    for (const w of data.sliderWrites.filter(x => x.at >= lo && x.at <= hi))
        console.log(Math.round(w.at), Number(w.v).toFixed(3));
})().catch(e => {
    console.error(e);
    process.exitCode = 1;
});
