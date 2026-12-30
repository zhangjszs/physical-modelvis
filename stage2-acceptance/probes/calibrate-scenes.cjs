/* 校准：15 场景在 1440×900 深色下的文字与墨迹分布，用于确定判据阈值 */
const { chromium, INSTRUMENT, openSceneById, ensure2D, freeze, measure, resetProbe } = require('./probe-lib.cjs');
const fs = require('fs');

const SCENES = [
    'projectile',
    'free-fall',
    'simple-pendulum',
    'spring',
    'collision',
    'circular-motion',
    'magnetic-field',
    'interference',
    'single-slit',
    'water-diffraction',
    'hologram',
    'em-induction',
    'bohr',
    'electron-diffraction',
    'alpha-scattering'
];

(async () => {
    const base = process.env.BASE ?? 'http://localhost:3000/';
    const out = process.env.OUT ?? '/tmp/calib.json';
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(INSTRUMENT);
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    const dump = [];
    for (const id of SCENES) {
        const name = await openSceneById(page, id);
        await ensure2D(page);
        const frozen = await freeze(page, 0.42);
        await resetProbe(page);
        await page.waitForTimeout(500);
        const m = await measure(page);
        const H = m.cssH;
        const rel = t => ({ t: t.t, y0: +(t.y0 / H).toFixed(3), y1: +(t.y1 / H).toFixed(3), x0: t.x0, x1: t.x1 });
        dump.push({
            id,
            name,
            frozen,
            css: [m.cssW, m.cssH],
            engine: m.engine,
            fallback: m.fallback,
            overflow: m.overflow,
            geometryOps: m.geometryOps,
            ink: m.ink,
            texts: m.texts.map(rel)
        });
        console.log(
            `--- ${id} (${name}) css=${m.cssW}x${m.cssH} bottomBand=${m.ink.bands[19].toFixed(2)} maxY=${m.ink.maxY.toFixed(3)} overflow=${m.overflow.length} geo=${m.geometryOps} result=${m.engine.hasResult}`
        );
        console.log(
            m.texts
                .map(t => `  ${(t.y0 / H).toFixed(2)} ${t.t.slice(0, 46)}`)
                .slice(0, 26)
                .join('\n')
        );
    }
    fs.writeFileSync(out, JSON.stringify(dump, null, 2));
    await browser.close();
})();
