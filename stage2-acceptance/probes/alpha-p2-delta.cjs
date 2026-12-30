/* P2 delta 复核：α 散射板书公式 ·5 与引擎 k 一致性（两组参数，真实页面） */
const { chromium, INSTRUMENT, openSceneById, ensure2D, freeze, measure, resetProbe } = require('./probe-lib.cjs');

const CASES = [
    { alphaEnergy: 5, targetZ: 79 },
    { alphaEnergy: 10, targetZ: 13 }
];

(async () => {
    const base = process.env.BASE ?? 'http://localhost:3003/';
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(INSTRUMENT);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await openSceneById(page, 'alpha-scattering');
    await ensure2D(page);

    const rows = [];
    for (const width of [1440, 320]) {
        for (let params of CASES) {
            await page.setViewportSize({ width, height: width === 320 ? 640 : 900 });
            await page.waitForTimeout(500);
            // 走真实参数面板：定位 .param-item[标签] 内的 .param-input 写入数值
            const applied = await page.evaluate(p => {
                const setInput = (label, value) => {
                    const item = [...document.querySelectorAll('.param-item')].find(el =>
                        (el.querySelector('.param-label')?.textContent ?? '').includes(label)
                    );
                    const input = item?.querySelector('.param-input');
                    if (!input) return false;
                    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
                    setter.call(input, String(value));
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    return true;
                };
                const a = setInput('α 粒子能量', p.alphaEnergy);
                const z = setInput('靶核电荷数', p.targetZ);
                return { a, z };
            }, params);
            if (!applied.a || !applied.z) {
                // 320 窄屏参数面板折叠：沿用当前已生效参数，只核验"画面 ↔ 引擎"一致
                const live = await page.evaluate(() => {
                    const s = window.__physvisStore.getState();
                    return { alphaEnergy: s.parameters.alphaEnergy, targetZ: s.parameters.targetZ };
                });
                params = live;
            } else {
                // 等防抖重解真正落到引擎结果（Z 与 k 同时更新）
                await page.waitForFunction(
                    p =>
                        window.__physvisStore?.getState?.().simulationResult?.diagnostics?.maxValues?.Z === p.targetZ &&
                        Math.abs(
                            (window.__physvisStore?.getState?.().simulationResult?.diagnostics?.maxValues?.k ?? 0) -
                                (2 * p.targetZ * 1.44) / (5 * p.alphaEnergy)
                        ) < 1e-9,
                    params,
                    { timeout: 15000 }
                );
            }
            await page.waitForTimeout(300);
            await freeze(page, 0);
            await resetProbe(page);
            await page.waitForTimeout(450);
            const m = await measure(page);
            const engineK = await page.evaluate(
                () => window.__physvisStore.getState().simulationResult?.diagnostics?.maxValues?.k ?? null
            );
            const joined = m.texts.map(t => t.t).join(' ');
            const compact = joined.replace(/\s+/g, '');
            const kValueText = m.texts
                .map(t => t.t)
                .find(t => /^-?\d+(\.\d+)? fm$/.test(t) && !t.includes('MeV'));
            const formulaLine = m.texts.filter(t => /k = 2Ze|4πε₀|arctan/.test(t.t)).map(t => t.t);
            const substituted = Number((joined.match(/=\s*([\d.]+)\s*fm/) ?? [])[1]);
            const hasFive = compact.includes('4πε₀·5Eₖ');
            const independent = (2 * params.targetZ * 1.44) / (5 * params.alphaEnergy);
            rows.push({
                width,
                params,
                css: `${m.cssW}x${m.cssH}`,
                engineK,
                kValueText,
                formulaLine,
                substituted,
                hasFive,
                independent: Number(independent.toFixed(4)),
                displayMatchesEngine: kValueText === `${engineK?.toFixed(2)} fm`,
                formulaMatchesEngine: Number.isFinite(substituted) ? Math.abs(substituted - engineK) < 0.005 : false,
                independentMatchesEngine: Math.abs(independent - engineK) < 1e-9,
                overflow: m.overflow.length,
                engineOk: m.engine.hasResult
            });
            console.log(JSON.stringify(rows.at(-1)));
        }
    }
    console.log('\npageErrors', errors.slice(0, 3));
    const ok = rows.every(
        r => r.hasFive && r.displayMatchesEngine && r.formulaMatchesEngine && r.independentMatchesEngine && r.overflow === 0
    );
    console.log(ok ? 'DELTA_ALPHA_P2: PASS' : 'DELTA_ALPHA_P2: FAIL');
    const fs = require('fs');
    if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify({ base, rows, pageErrors: errors }, null, 2));
    await browser.close();
    process.exitCode = ok ? 0 : 1;
})().catch(e => {
    console.error('FATAL', e);
    process.exit(1);
});
