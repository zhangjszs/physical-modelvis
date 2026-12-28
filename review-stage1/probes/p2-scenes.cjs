/**
 * 多场景时间语义抽查 + WP02 六项修复截图:
 *  - 每场景记录控件状态/标注/总时长, 与 plan-matrix.json 的引擎侧计划对比;
 *  - 单步前进两次, 校验时间前进且不跳变;
 *  - seek 到 50%, 读画布时间读数 (若有);
 *  - 关键场景截图。
 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

const MATRIX = JSON.parse(
    fs.readFileSync(path.join(L.EVIDENCE, 'data', 'plan-matrix.json'), 'utf8')
);
const byId = Object.fromEntries(MATRIX.map(r => [r.id, r]));

const TARGETS = [
    // WP02 六项修复
    'force-composition',
    'thermistor',
    'photoresistor',
    'light-control-switch',
    'bulb-vi',
    'sound-waveform',
    'cavendish',
    // 时长双口径
    'water-diffraction',
    'hologram',
    'bohr',
    'oil-film',
    'orbital',
    // 播放/单步历史问题
    'projectile',
    'simple-pendulum',
    'collision',
    'spring',
    'air-track',
    'circular-motion',
    'uniform-accelerated',
    'em-combined',
    'em-induction',
    'moment-of-inertia',
    'gas-law',
    'refraction',
    'interference',
    'single-slit',
    'total-internal-reflection',
    'capacitor-charge',
    'circuit',
    'magnetic-field',
    'hall-effect',
    'lc-oscillator',
    'ac-current',
    'diffusion',
    'liquid-mixing',
    'capillary',
    'surface-tension',
    'radiation-deflection',
    'geiger-counter',
    'micrometer-tool',
    'vernier-caliper-tool',
    'multimeter-tool'
];

const SHOT = new Set([
    'force-composition',
    'thermistor',
    'photoresistor',
    'light-control-switch',
    'bulb-vi',
    'sound-waveform',
    'cavendish',
    'water-diffraction',
    'hologram',
    'bohr',
    'oil-film',
    'orbital',
    'air-track',
    'spring',
    'circular-motion',
    'radiation-deflection'
]);

const CATALOG = JSON.parse(
    fs.readFileSync('/home/trae/shared/audit-wp01/data/catalog.json', 'utf8')
).scenes;
const nameOf = id => (CATALOG.find(s => s.id === id) || {}).name;

(async () => {
    const browser = await L.launch();
    const { page, errors } = await L.newPage(browser);
    const rows = [];
    for (const id of TARGETS) {
        const name = nameOf(id);
        if (!name) {
            console.error('skip', id);
            continue;
        }
        const row = { id, name };
        try {
            await L.openScene(page, name);
            await L.setMode(page, '2d');
            await page.waitForTimeout(400);
            const c0 = await L.controls(page);
            row.controls = { max: c0.max, labels: c0.labels, notes: c0.notes, disabled: c0.disabled, aria: c0.ariaText };
            row.expected = byId[id]
                ? {
                      kind: byId[id].kind,
                      axisKind: byId[id].axisKind,
                      durationS: byId[id].durationS,
                      engineTotal: byId[id].engineTotal,
                      demoDuration: byId[id].demoDuration,
                      samples: byId[id].samples
                  }
                : null;
            // 单步
            if (!c0.disabled) {
                await page.locator('.playback-buttons button[title="前进一步"]').click();
                await page.waitForTimeout(120);
                const s1 = await L.controls(page);
                await page.locator('.playback-buttons button[title="前进一步"]').click();
                await page.waitForTimeout(120);
                const s2 = await L.controls(page);
                row.step = { s0: c0.slider, s1: s1.slider, s2: s2.slider, d1: s1.slider - c0.slider, d2: s2.slider - s1.slider };
                // seek 50%
                const half = (c0.max ?? 0) / 2;
                await L.seek(page, half);
                const cs = await L.controls(page);
                row.seek = {
                    target: half,
                    slider: cs.slider,
                    aria: cs.ariaText,
                    canvas: (await L.canvasTexts(page)).filter(t => /s$/.test(t)).slice(-2)
                };
                // 播放推进 (300 ms)
                await page.locator('.playback-controls button[title="播放"]').click();
                await page.waitForTimeout(320);
                const cp = await L.controls(page);
                row.play = { slider: cp.slider, advanced: cp.slider - cs.slider };
                const pauseBtn = page.locator('.playback-controls button[title="暂停"]');
                if (await pauseBtn.count()) await pauseBtn.click();
                await page.waitForTimeout(120);
            } else {
                const stepDisabled = await page.evaluate(() =>
                    [...document.querySelectorAll('.playback-buttons button')].every(b => b.disabled)
                );
                row.disabledAll = stepDisabled;
            }
            if (SHOT.has(id)) {
                await L.shot(page, `evidence/scenes/${id}.png`);
                await L.stageShot(page, `evidence/scenes/${id}-stage.png`);
            }
            row.consoleErrors = errors.slice(-3);
        } catch (e) {
            row.fatal = String(e).slice(0, 200);
        }
        rows.push(row);
        console.error('done', id, row.fatal ?? '');
    }
    await browser.close();
    const out = path.join(L.EVIDENCE, 'data', 'scene-semantics.json');
    fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 1));
    const problems = [];
    for (const r of rows) {
        if (r.fatal) problems.push(`${r.id}: ${r.fatal}`);
        else if (r.expected && r.controls) {
            if (r.expected.kind === 'static') {
                if (!r.controls.disabled) problems.push(`${r.id}: 静态场景滑块未禁用`);
            } else if (r.controls.max !== null && Math.abs(r.controls.max - r.expected.durationS) > 0.011) {
                problems.push(`${r.id}: 滑块 max=${r.controls.max} 与计划 ${r.expected.durationS} 不一致`);
            }
            if (r.step && !(r.step.d1 > 0)) problems.push(`${r.id}: 单步无效 (d1=${r.step.d1})`);
            if (r.seek && Math.abs(r.seek.slider - r.seek.target) > Math.max(0.01, r.seek.target * 0.01))
                problems.push(`${r.id}: seek 未到目标 ${r.seek.slider} vs ${r.seek.target}`);
            if (r.play && !(r.play.advanced > 0)) problems.push(`${r.id}: 播放无推进`);
        }
    }
    console.log(JSON.stringify({ scenes: rows.length, problems }, null, 1));
    fs.writeFileSync(path.join(L.EVIDENCE, 'data', 'scene-semantics-problems.json'), JSON.stringify(problems, null, 1));
})().catch(e => {
    console.error('FATAL', e);
    process.exitCode = 1;
});
