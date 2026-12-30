/**
 * 第三阶段独立验收 · α 散射 P2（板书公式与引擎 k 同口径）两组参数实测
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:3000/';
const OUT = process.env.OUT ?? '/tmp/acceptance/out/alpha';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const record = (id, name, ok, detail = '') => {
    results.push({ id, name, ok, detail });
    console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} · ${name}${detail ? ` — ${detail}` : ''}`);
};

async function openScene(page, name) {
    const trigger = page.locator('.directory-drawer-trigger');
    if (await trigger.isVisible().catch(() => false)) {
        await trigger.click();
        await page.waitForTimeout(350);
    }
    const search = page.locator('.directory-search-input');
    await search.waitFor({ timeout: 15000 });
    await search.fill(name);
    await page.waitForTimeout(450);
    await page.locator('.directory-scene').first().click();
    await page.waitForTimeout(700);
    await search.fill('').catch(() => undefined);
}

(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('.app');
    await page.waitForTimeout(600);
    await openScene(page, 'α 粒子散射实验');
    await page.waitForFunction(() => Boolean(window.__physvisStore.getState().simulationResult));

    for (const group of [
        { alphaEnergy: 5, targetZ: 79 },
        { alphaEnergy: 10, targetZ: 13 }
    ]) {
        const tag = `E${group.alphaEnergy}_Z${group.targetZ}`;
        await page.evaluate(params => {
            const s = window.__physvisStore.getState();
            // 与 3D 直接操作/参数面板同一条链路：写参数并递增 stageEditEpoch → 防抖重解
            s.applyStageEdit(params);
        }, { ...group, duration: 5 });
        // 等引擎按新参数重解
        await page
            .waitForFunction(
                ([e, z]) => {
                    const s = window.__physvisStore.getState();
                    const k = s.simulationResult?.diagnostics?.maxValues?.k;
                    const expect = (2 * z * 1.44) / (5 * e);
                    return Number.isFinite(k) && Math.abs(k - expect) < 1e-6;
                },
                [group.alphaEnergy, group.targetZ],
                { timeout: 20000 }
            )
            .catch(() => null);
        await page.waitForTimeout(700);
        const st = await page.evaluate(() => {
            const s = window.__physvisStore.getState();
            const mv = s.simulationResult?.diagnostics?.maxValues ?? {};
            return { params: s.parameters, k: mv.k, theta: mv.thetaMax ?? mv.deflectionAngle ?? null, keys: Object.keys(mv) };
        });
        const expectK = (2 * group.targetZ * 1.44) / (5 * group.alphaEnergy);
        const shot = path.join(OUT, `alpha-board_${tag}.png`);
        await page.locator('.stage-viewport canvas').first().screenshot({ path: shot });
        // 页面里是否还有同口径的 k 文本（DOM 读数）
        const domText = await page.locator('.app').innerText();
        const domK = domText.match(/k\s*=\s*([\d.]+)\s*fm/);
        record(
            'P2',
            `α 散射 ${tag}：引擎 k 与板书公式系数 5 的独立复算一致`,
            Number.isFinite(st.k) && Math.abs(st.k - expectK) < 1e-6,
            `引擎 maxValues.k=${st.k} fm · 独立复算 2Ze²/(4πε₀·5Eₖ)=${expectK} fm · 参数 ${JSON.stringify(st.params)} · 截图 ${path.basename(shot)}${domK ? ` · DOM 读数 k=${domK[1]} fm` : ''}`
        );
    }

    // 板书公式文本：源码层同口径（运行时由 vitest 记录画布断言）
    const boardSource = await page.evaluate(() => document.body.innerText.includes('2Ze²'));
    record('P2b', '页面 DOM 未暴露板书公式（由画布绘制，源码+单测覆盖）', boardSource === false, `DOM 含公式文本=${boardSource}`);

    await browser.close();
    fs.writeFileSync(path.join(OUT, 'alpha-results.json'), JSON.stringify({ baseUrl: BASE_URL, results }, null, 2));
    process.exit(results.every(r => r.ok) ? 0 : 1);
})();
