/**
 * 第二阶段独立验收 · 2D 板书矩阵
 *
 * 15 个 WP04 精修场景 × 六档视口 × 深浅主题，逐次做：
 *   - 五分区版面（标题 / 读数 / 绘制 / 图例 / 公式）是否都在位且顺序正确；
 *   - 文字包围盒是否越出画布（文字不越界）；
 *   - 内容是否延伸到画布底部（下半空白消除）；
 *   - 是否有引擎结果（无回退）/ 是否出现回退或"无数据"读数。
 *
 * 用法：BASE=http://localhost:3000/ OUT=... SHOTS=dir MODE=matrix|shots node 2d-acceptance.cjs
 */
const fs = require('fs');
const path = require('path');
const { chromium, INSTRUMENT, openSceneById, ensure2D, freeze, seekViaUI, measure, resetProbe } = require('./probe-lib.cjs');

const SCENES = [
    { id: 'projectile', title: '抛体运动', formula: 'v₀cosθ' },
    { id: 'free-fall', title: '自由落体运动', formula: '½gt²' },
    { id: 'simple-pendulum', title: '单摆', formula: '2π√(L/g)' },
    { id: 'spring', title: '弹簧振子', formula: 'A·cos(ωt)' },
    { id: 'collision', title: '一维碰撞', formula: 'm₁v₁ + m₂v₂' },
    { id: 'circular-motion', title: '匀速圆周运动', formula: 'v = ωr' },
    { id: 'magnetic-field', title: '带电粒子在匀强磁场', formula: 'R = mv/(qB)' },
    { id: 'interference', title: '杨氏双缝干涉', formula: 'Δy = λL/d' },
    { id: 'single-slit', title: '单缝衍射', formula: 'sinβ/β' },
    { id: 'water-diffraction', title: '水波衍射', formula: 'sinθ ≈ λ/a' },
    { id: 'hologram', title: '全息照相', formula: '2AᵣAₒcos' },
    { id: 'em-induction', title: '电磁感应', formula: 'ε = −N·dΦ/dt' },
    { id: 'bohr', title: '玻尔氢原子模型', formula: 'Eₙ = E₁/n²' },
    { id: 'electron-diffraction', title: '电子衍射', formula: 'λ = h/√(2meV)' },
    { id: 'alpha-scattering', title: 'α 粒子卢瑟福散射', formula: 'θ = 2·arctan(k/b)' }
];

const VIEWPORTS = [
    { w: 320, h: 640 },
    { w: 390, h: 844 },
    { w: 768, h: 1024 },
    { w: 1366, h: 768 },
    { w: 1440, h: 900 },
    { w: 1920, h: 1080 }
];

const SHOT_SCENES = new Set(['projectile', 'collision', 'interference']);

const MODE = process.env.MODE ?? 'matrix';
const BASE = process.env.BASE ?? 'http://localhost:3000/';
const OUT = process.env.OUT ?? '/tmp/2d.json';
const SHOTS = process.env.SHOTS ?? '';
const ASSERT = process.env.ASSERT === '1';

function norm(text) {
    return String(text).replace(/\s+/g, ' ').trim();
}

function evaluate(m, scene) {
    const H = m.cssH;
    const W = m.cssW;
    const texts = m.texts;
    const joined = norm(texts.map(t => t.t).join(' '));
    const inBand = (a, b) => texts.filter(t => t.y0 / H >= a && t.y0 / H <= b);
    const numeric = texts.filter(t => /\d/.test(t.t));
    const bandsInk = (a, b) =>
        m.ink.bands.slice(Math.floor(a * 20), Math.ceil(b * 20)).reduce((s, v) => s + v, 0);
    const checks = {
        headerTitle: inBand(0, 0.06).length > 0 && joined.includes(scene.title),
        headerSubtitle: inBand(0.05, 0.14).length > 0,
        readoutBand: inBand(0.1, 0.42).length >= 4,
        readoutValues: inBand(0.1, 0.42).filter(t => /\d/.test(t.t)).length >= 2,
        plotGeometry: m.geometryOps > 0,
        plotInk: bandsInk(0.35, 0.75) > 1,
        legendBand: inBand(0.76, 0.86).length >= 2,
        formulaLabel: texts.some(t => t.t.includes('公式') && t.y0 / H >= 0.75),
        formulaToken: joined.includes(scene.formula),
        conclusionBand: texts.some(t => t.y0 / H >= 0.88),
        bottomFilled: Math.max(...texts.map(t => t.y1)) / H >= 0.86,
        textInsideCanvas: m.overflow.length === 0,
        insideHorizontally: texts.every(t => t.x0 >= -0.5 && t.x1 <= W + 0.5),
        engineResult: m.engine.hasResult && m.engine.trajectoryPoints > 0,
        noFallback: !m.fallback.equipmentError && !m.fallback.threeStage,
        noMissingReadout: !texts.some(t => t.t === '—' || t.t.startsWith('暂无结果'))
    };
    return { checks, joined, H, W };
}

async function setTheme(page, theme) {
    // 合并树有 __physvisStore 探针：直接按 store 保证终态
    const viaStore = await page.evaluate(target => {
        const store = window.__physvisStore;
        if (!store?.getState) return null;
        if (store.getState().theme !== target) store.getState().toggleTheme();
        return store.getState().theme;
    }, theme);
    if (viaStore) {
        await page.waitForTimeout(250);
        return viaStore;
    }
    // 基线树没有探针：按主题按钮文案判断当前主题（深色时按钮显示「浅色」）
    const label = await page.evaluate(() => {
        const button = [...document.querySelectorAll('button')].find(b => /浅色|深色/.test(b.textContent || ''));
        return button ? button.textContent.trim() : null;
    });
    const current = label && label.includes('浅色') ? 'dark' : 'light';
    if (current === theme) return current;
    await page
        .getByRole('button', { name: /浅色|深色/ })
        .first()
        .click({ timeout: 5000 });
    await page.waitForTimeout(250);
    return theme;
}

(async () => {
    if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(INSTRUMENT);
    const errors = [];
    page.on('pageerror', e => errors.push(`PAGEERROR ${e.message}`));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });

    const rows = [];
    const themes = MODE === 'matrix' ? ['dark', 'light'] : ['dark', 'light'];
    const viewports = MODE === 'matrix' ? VIEWPORTS : VIEWPORTS;

    for (const scene of SCENES) {
        // 先在大视口打开场景与 2D 板书：小视口下目录侧栏会被响应式折叠，点不到
        await page.setViewportSize({ width: 1440, height: 900 });
        const name = await openSceneById(page, scene.id);
        await ensure2D(page);
        for (const vp of viewports) {
            if (MODE === 'shots' && !SHOT_SCENES.has(scene.id) && !(vp.w === 1440 && vp.h === 900)) continue;
            for (const theme of themes) {
                await page.setViewportSize({ width: vp.w, height: vp.h });
                await page.waitForTimeout(500);
                const actualTheme = await setTheme(page, theme);
                const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
                const seek = ASSERT ? await freeze(page, 0.42) : await seekViaUI(page, 0.42);
                await resetProbe(page);
                await page.waitForTimeout(450);
                const m = await measure(page);
                const { checks } = evaluate(m, scene);
                const failed = ASSERT
                    ? Object.entries(checks)
                          .filter(([, ok]) => !ok)
                          .map(([k]) => k)
                    : [];
                const shot = SHOTS
                    ? path.join(SHOTS, `${scene.id}__${vp.w}x${vp.h}__${theme}.png`)
                    : null;
                if (shot) {
                    await page.locator('.canvas-wrapper canvas').first().screenshot({ path: shot });
                }
                rows.push({
                    scene: scene.id,
                    name,
                    viewport: `${vp.w}x${vp.h}`,
                    theme,
                    actualTheme,
                    bg,
                    seek,
                    narrowed: m.cssW < vp.w * 0.5,
                    css: `${m.cssW}x${m.cssH}`,
                    dpr: m.dpr,
                    textCount: m.textCount,
                    geometryOps: m.geometryOps,
                    bottomInk: Number(m.ink.bands[19].toFixed(2)),
                    inkMaxY: Number(m.ink.maxY.toFixed(3)),
                    overflow: m.overflow,
                    engine: m.engine,
                    checks,
                    failed,
                    shot
                });
                console.log(
                    `${failed.length === 0 ? 'PASS' : 'FAIL'} ${scene.id} ${vp.w}x${vp.h} ${theme} css=${m.cssW}x${m.cssH} texts=${m.textCount} bottomInk=${m.ink.bands[19].toFixed(1)} ${failed.join(',')}`
                );
            }
        }
    }
    fs.writeFileSync(OUT, JSON.stringify({ base: BASE, mode: MODE, rows, pageErrors: errors }, null, 2));
    const fails = rows.filter(r => r.failed.length > 0);
    console.log(`\n=== 汇总 ${MODE} ===`);
    console.log(`采集 ${rows.length} · 全项通过 ${rows.length - fails.length} · 有失败项 ${fails.length}`);
    if (fails.length) {
        const byCheck = {};
        for (const f of fails) for (const c of f.failed) byCheck[c] = (byCheck[c] ?? 0) + 1;
        console.log('失败项分布:', JSON.stringify(byCheck));
        for (const f of fails.slice(0, 15)) console.log(`  - ${f.scene} ${f.viewport} ${f.theme}: ${f.failed.join(',')}`);
    }
    const narrowed = rows.filter(r => r.narrowed);
    if (narrowed.length) {
        console.log('画布异常变窄（< 视口宽度 50%）:', narrowed.length);
        const byVp = {};
        for (const r of narrowed) byVp[r.viewport] = (byVp[r.viewport] ?? 0) + 1;
        console.log('  分布:', JSON.stringify(byVp), '示例 css:', narrowed.slice(0, 3).map(r => `${r.scene}@${r.viewport}=${r.css}`).join(' '));
    }
    await browser.close();
    process.exitCode = !ASSERT || fails.length === 0 ? 0 : 1;
})().catch(error => {
    console.error('FATAL', error);
    process.exit(1);
});
