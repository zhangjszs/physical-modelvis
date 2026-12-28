/** 复审: 汇总 123 场景重跑结果, 对比 WP01 基线 (同口径自动判据)。 */
const fs = require('node:fs');
const path = require('node:path');

const MINE = '/tmp/stage1-review2/audit-wp01/data/scenes';
const BASE = '/home/trae/shared/audit-wp01/data/scenes';
const OUT = '/workspace/physical-modelvis-8wowb7yy/review-stage1-ext/data/audit-summary.json';

const read = dir =>
    fs
        .readdirSync(dir)
        .filter(f => f.endsWith('.json'))
        .map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const mine = read(MINE);
const base = read(BASE);
const baseById = new Map(base.map(r => [r.sceneId, r]));

const cat = {};
const issueRows = [];
for (const r of mine) {
    for (const i of r.issues ?? []) {
        cat[i.category] = (cat[i.category] ?? 0) + 1;
        issueRows.push({ scene: r.sceneId, category: i.category, severity: i.severity, actual: i.actual });
    }
}

const fallback = { pass: 0, warn: 0, fail: 0, error: 0, missing: 0 };
for (const r of mine) {
    const s = r.fallback?.status;
    if (s in fallback) fallback[s]++;
    else fallback.missing++;
}

const capCount = { pass: 0, flag: 0 };
const flagReason = {};
for (const r of mine) {
    for (const c of r.captures ?? []) {
        capCount[c.status]++;
        for (const f of c.flags ?? []) flagReason[f] = (flagReason[f] ?? 0) + 1;
    }
}

const steps = [];
for (const r of mine) {
    const s = r.interactions?.step;
    if (!s) {
        steps.push({ scene: r.sceneId, advanced: null });
        continue;
    }
    steps.push({ scene: r.sceneId, advanced: s.advanced, before: s.before?.sliderValue, after: s.after?.sliderValue });
}
const zeroSteps = steps.filter(s => s.advanced != null && !(s.advanced > 1e-9));

/* 21 项未解决中的「模型过小」: 用 stage 像素 bbox 面积占比对比基线 */
const SMALL = [
    'circular-motion',
    'micrometer-tool',
    'em-damping',
    'em-induction',
    'mutual-inductance',
    'photoresistor',
    'reed-switch',
    'self-inductance',
    'thermistor',
    'geiger-counter',
    'liquid-mixing'
];
const smallCompare = [];
for (const id of SMALL) {
    const b = baseById.get(id);
    const m = mine.find(r => r.sceneId === id);
    const pick = r => {
        if (!r) return null;
        const out = {};
        for (const mode of ['3d', '2d']) {
            const c = (r.captures ?? []).find(x => x.mode === mode && x.viewport === '1440x900');
            out[mode] = c?.pixels?.bbox?.areaRatio ?? null;
        }
        return out;
    };
    smallCompare.push({ scene: id, baseline: pick(b), mine: pick(m) });
}

/* 基线 80 项里非「单步」的自动问题, 对照本次是否复现 */
const baseIssues = JSON.parse(fs.readFileSync('/home/trae/shared/audit-wp01/issues.json', 'utf8')).issues;
const nowIssues = new Set(issueRows.map(i => `${i.scene}|${i.category}`));
const unresolved = baseIssues
    .filter(b => b.category !== '单步无效')
    .map(b => ({ id: b.id, category: b.category, stillPresent: nowIssues.has(b.id) }));

const result = {
    generatedAt: new Date().toISOString(),
    sceneCount: mine.length,
    baseCount: base.length,
    issues: { total: issueRows.length, byCategory: cat, rows: issueRows },
    fallback,
    captures: capCount,
    flagReasons: flagReason,
    step: { checked: steps.filter(s => s.advanced != null).length, zero: zeroSteps },
    smallSubject: smallCompare,
    nonStepBaseline: { total: unresolved.length, stillPresent: unresolved.filter(u => u.stillPresent) },
    baselineFallback: base.reduce(
        (acc, r) => {
            const s = r.fallback?.status;
            if (s in acc) acc[s]++;
            return acc;
        },
        { pass: 0, warn: 0, fail: 0, error: 0, missing: 0 }
    )
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
console.log(
    JSON.stringify(
        {
            sceneCount: result.sceneCount,
            issues: result.issues.total,
            byCategory: cat,
            fallback,
            captures: capCount,
            flagReasons: flagReason,
            stepsChecked: result.step.checked,
            zero: zeroSteps,
            nonStepBaseline: result.nonStepBaseline
        },
        null,
        1
    )
);
for (const s of smallCompare) console.log('SMALL', s.scene, JSON.stringify(s.baseline), '->', JSON.stringify(s.mine));
