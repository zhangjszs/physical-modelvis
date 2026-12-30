/* 冒烟：单场景观测，用于校准阈值 */
const { chromium, INSTRUMENT, openScene, ensure2D, freeze, measure, resetProbe } = require('./probe-lib.cjs');

(async () => {
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(INSTRUMENT);
    await page.goto(process.env.BASE ?? 'http://localhost:3000/', { waitUntil: 'domcontentloaded' });
    await openScene(page, '抛体运动 (平抛+斜抛)');
    await ensure2D(page);
    console.log('freeze', await freeze(page, 0.42));
    await resetProbe(page);
    await page.waitForTimeout(500);
    const m = await measure(page);
    console.log(JSON.stringify({ css: [m.cssW, m.cssH], ink: m.ink, engine: m.engine, fallback: m.fallback, geometryOps: m.geometryOps, overflow: m.overflow.length, count: m.texts.length }, null, 2));
    console.log(m.texts.map(t => `${t.t} @(${t.x0},${t.y0})-(${t.x1},${t.y1}) ${t.size}px`).join('\n'));
    await browser.close();
})();
