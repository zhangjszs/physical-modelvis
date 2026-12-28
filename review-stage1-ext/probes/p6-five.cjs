/** 复审: 5 项必修的浏览器独立验证 (灯泡/光控游标/α 轴口径/亚毫秒单步)。 */
const fs = require('node:fs');
const L = require('./lib.cjs');

const OUT = '/workspace/physical-modelvis-8wowb7yy/review-stage1-ext/data/five-items.json';
const results = { bulb: null, lightControl: [], alpha: null, subMs: [], generatedAt: new Date().toISOString() };

/** canvas 元素截图 → 在页面内解码, 返回琥珀色像素分布与游标圆心/曲线 y。 */
async function amberAnalysis(page, buf, frac) {
    const dataUrl = `data:image/png;base64,${buf.toString('base64')}`;
    return page.evaluate(
        async ({ dataUrl, frac }) => {
            const img = new Image();
            img.src = dataUrl;
            await img.decode();
            const W = img.width,
                H = img.height;
            const c = document.createElement('canvas');
            c.width = W;
            c.height = H;
            const ctx = c.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(img, 0, 0);
            const d = ctx.getImageData(0, 0, W, H).data;
            const left = 0.42 * W,
                top = 50,
                width = 0.55 * W,
                height = 0.42 * H;
            const amber = (x, y) => {
                const i = (y * W + x) * 4;
                const r = d[i],
                    g = d[i + 1],
                    b = d[i + 2];
                return r > 170 && g > 110 && b < 110 && r - b > 90;
            };
            // 9×9 窗口密度最大的位置 = 半径 4 的实心圆点
            let best = { sum: 0, x: 0, y: 0 };
            for (let y = Math.ceil(top) + 4; y < top + height - 4; y++) {
                for (let x = Math.ceil(left) + 4; x < left + width - 4; x++) {
                    let s = 0;
                    for (let dy = -4; dy <= 4; dy++)
                        for (let dx = -4; dx <= 4; dx++) if (amber(x + dx, y + dy)) s++;
                    if (s > best.sum) best = { sum: s, x, y };
                }
            }
            if (best.sum < 30) return { W, H, chart: { left, top, width, height }, dot: null, note: 'no-blob' };
            // 窗口内质心
            let sx = 0,
                sy = 0,
                n = 0;
            for (let dy = -5; dy <= 5; dy++)
                for (let dx = -5; dx <= 5; dx++) {
                    const x = best.x + dx,
                        y = best.y + dy;
                    if (amber(x, y)) {
                        sx += x;
                        sy += y;
                        n++;
                    }
                }
            const dot = { x: sx / n, y: sy / n, pixels: n };
            // 曲线 y: 排除圆点邻域后, 逐列取琥珀像素中位数, 再对 ±18 列做线性回归
            const cols = [];
            for (let x = Math.max(Math.ceil(left) + 1, Math.round(dot.x) - 18); x <= Math.min(left + width - 1, Math.round(dot.x) + 18); x++) {
                if (Math.abs(x - dot.x) <= 6) continue;
                const ys = [];
                for (let y = Math.ceil(top) + 1; y < top + height - 1; y++) if (amber(x, y)) ys.push(y);
                if (ys.length) cols.push({ x, y: ys.reduce((a, b) => a + b, 0) / ys.length });
            }
            let curveY = null,
                fit = null;
            if (cols.length >= 6) {
                const mx = cols.reduce((a, b) => a + b.x, 0) / cols.length;
                const my = cols.reduce((a, b) => a + b.y, 0) / cols.length;
                let num = 0,
                    den = 0;
                for (const p of cols) {
                    num += (p.x - mx) * (p.y - my);
                    den += (p.x - mx) * (p.x - mx);
                }
                const k = den ? num / den : 0;
                curveY = my + k * (dot.x - mx);
                fit = { k: +k.toFixed(4), cols: cols.length };
            }
            const expectedX = left + frac * width;
            return {
                W,
                H,
                chart: { left, top, width, height },
                dot,
                curveY,
                fit,
                dx: +(dot.x - expectedX).toFixed(3),
                dy: curveY == null ? null : +(dot.y - curveY).toFixed(3),
                expectedX: +expectedX.toFixed(2)
            };
        },
        { dataUrl, frac }
    );
}

async function decodeDiff(page, bufA, bufB) {
    return page.evaluate(
        async ({ a, b }) => {
            const load = async src => {
                const img = new Image();
                img.src = src;
                await img.decode();
                const c = document.createElement('canvas');
                c.width = img.width;
                c.height = img.height;
                const x = c.getContext('2d', { willReadFrequently: true });
                x.drawImage(img, 0, 0);
                return x.getImageData(0, 0, img.width, img.height).data;
            };
            const da = await load(a),
                db = await load(b);
            if (da.length !== db.length) return { changedRatio: 1, sizeMismatch: true };
            let changed = 0;
            for (let i = 0; i < da.length; i += 4) {
                if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 30)
                    changed++;
            }
            return { changedRatio: changed / (da.length / 4) };
        },
        { a: `data:image/png;base64,${bufA.toString('base64')}`, b: `data:image/png;base64,${bufB.toString('base64')}` }
    );
}

(async () => {
    const browser = await L.launch();
    const { page } = await L.newPage(browser);

    /* 1. 小灯泡工作点 */
    await L.openScene(page, '小灯泡伏安特性');
    await L.setMode(page, '2d');
    await page.waitForTimeout(700);
    const bulbTexts = await L.canvasTexts(page);
    const work = bulbTexts.find(t => /工作点\s*\(/.test(t));
    const m = work ? /工作点\s*\(([\d.]+)\s*V,\s*([\d.]+)\s*A\)/.exec(work) : null;
    results.bulb = { text: work ?? null, u: m ? Number(m[1]) : null, i: m ? Number(m[2]) : null, texts: bulbTexts.filter(t => /工作点|负载线|U\/V|I/.test(t)).slice(0, 6) };
    await L.stageShot(page, 'evidence/five/1-bulb-vi.png');

    /* 2. 光控开关游标 */
    await L.openScene(page, '光控开关 (光敏+继电器)');
    await L.setMode(page, '2d');
    await page.waitForTimeout(600);
    const c0 = await L.controls(page);
    const max = c0.max;
    for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
        await L.seek(page, +(frac * max).toFixed(6));
        await page.waitForTimeout(260);
        const buf = await page.locator('.stage-viewport canvas').first().screenshot({ type: 'png' });
        const an = await amberAnalysis(page, buf, frac);
        const texts = await L.canvasTexts(page);
        const note = texts.find(t => t.startsWith('播放 ') && t.includes(' s ≈ ')) ?? null;
        const hour = note ? Number(/≈ ([\d.]+) h/.exec(note)[1]) : null;
        results.lightControl.push({ frac, slider: (await L.controls(page)).slider, max, note, hour, ...an });
        if (frac === 0.5) await L.stageShot(page, 'evidence/five/2-light-control-mid.png');
    }

    /* 3. α 散射轴口径 */
    await L.openScene(page, 'α 粒子散射实验');
    await L.setMode(page, '2d');
    await page.waitForTimeout(600);
    const alphaControls = await L.controls(page);
    const alphaTexts = await L.canvasTexts(page);
    results.alpha = {
        notes: alphaControls.notes,
        labels: alphaControls.labels,
        canvasClock: alphaTexts.filter(t => /^t = /.test(t)).slice(0, 3),
        canvasSubtitle: alphaTexts.filter(t => /示意|实际飞行|时间轴/.test(t)).slice(0, 5),
        hasPhysicalNote: alphaControls.notes.some(n => /物理时间轴/.test(n.text)),
        stepNote: alphaControls.notes.find(n => /教学演示轴/.test(n.text))?.text ?? null
    };
    await L.stageShot(page, 'evidence/five/3-alpha-axis.png');

    /* 4. 三个亚毫秒场景单步 */
    for (const [name, expectedStep] of [
        ['匀强磁场', 1e-4],
        ['电磁复合场', 1e-4],
        ['互感现象 (双线圈)', 2e-4]
    ]) {
        await L.openScene(page, name);
        await L.setMode(page, '2d');
        await page.waitForTimeout(500);
        const before = await L.controls(page);
        const t0Texts = await L.canvasTexts(page);
        const shot0 = await page.locator('.stage-viewport canvas').first().screenshot({ type: 'png' });
        await page.locator('.playback-buttons button[title="前进一步"]').click();
        await page.waitForTimeout(400);
        const s1 = await L.controls(page);
        const t1Texts = await L.canvasTexts(page);
        const shot1 = await page.locator('.stage-viewport canvas').first().screenshot({ type: 'png' });
        await page.locator('.playback-buttons button[title="前进一步"]').click();
        await page.waitForTimeout(400);
        const s2 = await L.controls(page);
        const t2Texts = await L.canvasTexts(page);
        const diff = await decodeDiff(page, shot0, shot1);
        const clock = (arr) => arr.filter(t => /^t = /.test(t)).slice(0, 2);
        results.subMs.push({
            name,
            expectedStep,
            before: { slider: before.slider, max: before.max, labels: before.labels, aria: before.ariaText },
            s1: { slider: s1.slider, labels: s1.labels, aria: s1.ariaText, clocks: clock(t1Texts) },
            s2: { slider: s2.slider, labels: s2.labels, aria: s2.ariaText, clocks: clock(t2Texts) },
            beforeClocks: clock(t0Texts),
            d1: +(s1.slider - before.slider).toFixed(7),
            d2: +(s2.slider - s1.slider).toFixed(7),
            changedRatio: +diff.changedRatio.toFixed(4),
            buttonDisabled: before.buttons.find(b => b.title === '前进一步')?.disabled ?? null
        });
        await L.stageShot(page, `evidence/five/4-step-${results.subMs.length}.png`);
    }

    await browser.close();
    fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
    console.log(JSON.stringify(results, null, 1));
})().catch(e => {
    console.error('FATAL', e.stack || e.message);
    process.exitCode = 1;
});
