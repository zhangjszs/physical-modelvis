/** 补充: 25 个未覆盖场景的单步有效性 + 404 资源定位。 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

const IDS =
    'ampere-force,current-magnetic,efield-lines,electrostatic-shielding,em-wave-hertz,faraday-cup,parallel-plate-capacitor,resistance-law,center-of-gravity,micro-deformation,em-wave-communication,magnetic-force,mutual-inductance,security-alarm,strain-gauge,adiabatic-compression,energy-transformation,joule-electrical,joule-mechanical,liquid-crystal,molecular-force,perpetuum-mobile,radioactive,wetting,resonance-curve'.split(
        ','
    );
const CATALOG = JSON.parse(
    fs.readFileSync('/home/trae/shared/audit-wp01/data/catalog.json', 'utf8')
).scenes;

(async () => {
    const browser = await L.launch();
    const { page, errors } = await L.newPage(browser);
    const failed = [];
    page.on('requestfailed', r => failed.push(`${r.failure()?.errorText} ${r.url()}`));
    page.on('response', r => {
        if (r.status() === 404) failed.push(`404 ${r.url()}`);
    });
    const rows = [];
    for (const id of IDS) {
        const name = (CATALOG.find(s => s.id === id) || {}).name;
        if (!name) continue;
        const row = { id, name };
        try {
            await L.openScene(page, name);
            await L.setMode(page, '2d');
            await page.waitForTimeout(250);
            const c0 = await L.controls(page);
            const sliderStep = await page.evaluate(() => {
                const s = document.querySelector('.playback-controls input[type=range]');
                return s ? { step: s.step, min: s.min, max: s.max } : null;
            });
            if (!c0.disabled) {
                await page.locator('.playback-buttons button[title="前进一步"]').click();
                await page.waitForTimeout(120);
                const c1 = await L.controls(page);
                await page.locator('.playback-buttons button[title="前进一步"]').click();
                await page.waitForTimeout(120);
                const c2 = await L.controls(page);
                row.step = { s0: c0.slider, s1: c1.slider, s2: c2.slider, aria: c2.ariaText };
            } else {
                row.step = null;
            }
            row.controls = { max: c0.max, notes: c0.notes.map(n => n.text), disabled: c0.disabled };
            row.sliderStep = sliderStep;
        } catch (e) {
            row.fatal = String(e).slice(0, 150);
        }
        rows.push(row);
        console.error('done', id);
    }
    await browser.close();
    fs.writeFileSync(
        path.join(L.EVIDENCE, 'data', 'step-supplement.json'),
        JSON.stringify({ rows, failedRequests: [...new Set(failed)].slice(0, 10) }, null, 1)
    );
    const bad = rows.filter(r => r.step && !(r.step.s1 - r.step.s0 > 0));
    console.log(
        JSON.stringify(
            { checked: rows.length, ineffective: bad.map(r => ({ id: r.id, step: r.step, sliderStep: r.sliderStep })), failed: [...new Set(failed)].slice(0, 5) },
            null,
            1
        )
    );
})().catch(e => {
    console.error('FATAL', e);
    process.exitCode = 1;
});
