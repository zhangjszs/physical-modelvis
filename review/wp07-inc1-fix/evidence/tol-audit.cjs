// 独立审算：逐场景实际偏差 vs 基线 tol，判断容差是否被放大到失去判据意义
const fs = require('fs');
const g = JSON.parse(fs.readFileSync('/tmp/wp07f/new/visualization/tests/accuracy/fixtures/wp07-solver-golden.json', 'utf8'));
const res = JSON.parse(fs.readFileSync('/tmp/wp07f/scene-results.json', 'utf8'));

const num = v => (typeof v === 'number' ? v : NaN);
const eq = (a, e) => (Number.isNaN(a) && Number.isNaN(e)) || a === e;
function dev(actual, expected, tol, store) {
    const a = num(actual), e = num(expected);
    if (Number.isFinite(e)) store.maxAbsScale = Math.max(store.maxAbsScale, Math.abs(e));
    if (eq(a, e)) return;
    const scale = Math.max(Math.abs(e), 1);
    const d = Math.abs(a - e) / scale;
    store.maxDev = Math.max(store.maxDev, d);
    store.maxAbsScale = Math.max(store.maxAbsScale, Math.abs(e));
    if (d > tol) store.violations++;
}

const rows = [];
for (const [id, rec] of Object.entries(g.records)) {
    const r = res[id];
    const st = { maxDev: 0, maxAbsScale: 0, violations: 0 };
    r.trajectories.forEach((points, ti) => {
        const span = rec.traj[ti];
        if (!span) return;
        for (const [i, t, x, y, vx, vy, ax, ay, ke, pe] of span.samples) {
            const p = points[i]; if (!p) { st.violations++; continue; }
            dev(p.t, t, rec.tol, st); dev(p.position.x, x, rec.tol, st); dev(p.position.y, y, rec.tol, st);
            dev(p.velocity.x, vx, rec.tol, st); dev(p.velocity.y, vy, rec.tol, st);
            dev(p.acceleration?.x, ax, rec.tol, st); dev(p.acceleration?.y, ay, rec.tol, st);
            dev(p.kineticEnergy, ke, rec.tol, st); dev(p.potentialEnergy, pe, rec.tol, st);
        }
    });
    rec.keyframes.forEach(([t, x, y, vx, vy], i) => {
        const k = r.keyframes[i]; if (!k) { st.violations++; return; }
        dev(k.t, t, rec.tol, st); dev(k.position.x, x, rec.tol, st); dev(k.position.y, y, rec.tol, st);
        dev(k.velocity.x, vx, rec.tol, st); dev(k.velocity.y, vy, rec.tol, st);
    });
    for (const [key, series] of Object.entries(rec.charts)) {
        const pts = r.charts[key]?.points ?? [];
        for (const [i, x, y] of series.samples) {
            const p = pts[i]; if (!p) { st.violations++; continue; }
            dev(p.x, x, rec.tol, st); dev(p.y, y, rec.tol, st);
        }
    }
    rec.conserved.forEach(([name, initial, final, maxDev, conserved], i) => {
        const c = r.diagnostics.conservedQuantities[i]; if (!c) { st.violations++; return; }
        if (c.name !== name || c.conserved !== conserved) st.violations++;
        dev(c.initialValue, initial, rec.tol, st); dev(c.finalValue, final, rec.tol, st); dev(c.maxDeviation, maxDev, rec.tol, st);
    });
    for (const [k, v] of Object.entries(rec.maxValues)) dev(r.diagnostics.maxValues[k], v, rec.tol, st);
    rows.push({ id, cls: rec.class, tol: rec.tol, maxDev: st.maxDev, ratio: st.maxDev / rec.tol, absTolAtMax: rec.tol * Math.max(st.maxAbsScale, 1), maxAbsScale: st.maxAbsScale, violations: st.violations, reason: rec.reason });
}

rows.sort((a, b) => b.ratio - a.ratio);
const violations = rows.filter(r => r.violations > 0);
console.log('场景数', rows.length, '| 实际偏差超容差场景', violations.length);
console.log('maxDev=0 的场景', rows.filter(r => r.maxDev === 0).length, '/', rows.length);
console.log('maxDev>0 的场景', rows.filter(r => r.maxDev > 0).length, '→ 最大实际相对偏差', Math.max(...rows.map(r => r.maxDev)).toExponential(3));
console.log('maxDev/tol 最大值', rows[0].ratio.toExponential(3), '@', rows[0].id);
console.log('maxDev/tol > 0.01 的场景数', rows.filter(r => r.ratio > 0.01).length);
console.log('\n== 偏差最高的 8 个场景');
for (const r of rows.slice(0, 8)) console.log(`  ${r.id.padEnd(24)} ${r.cls.padEnd(10)} tol=${r.tol.toExponential(1)} maxDev=${r.maxDev.toExponential(2)} ratio=${r.ratio.toExponential(2)} 值域max=${r.maxAbsScale.toExponential(2)}`);
console.log('\n== 抽查 10 个场景（含 2 个 capped）');
const capped = rows.filter(r => r.cls === 'capped');
const spread = ['projectile', 'spring', 'em-combined', 'brownian-motion', 'mechanical-wave', 'circular-motion', 'circuit', 'heat-transfer', 'alpha-scattering'];
const picked = [...capped, ...rows.filter(r => spread.includes(r.id))];
const seen = new Set();
for (const r of picked) {
    if (seen.has(r.id)) continue; seen.add(r.id);
    const tolAbs = r.tol * Math.max(r.maxAbsScale, 1);
    console.log(`  ${r.id.padEnd(22)} ${r.cls.padEnd(10)} tol=${r.tol.toExponential(1)} 实际最大相对偏差=${r.maxDev.toExponential(2)} 占容差=${(r.ratio * 100).toFixed(4)}%  值域max=${r.maxAbsScale.toExponential(2)} 绝对容差≈${tolAbs.toExponential(2)}`);
}
console.log('\n== capped 场景的 reason 与 class 一致性');
for (const r of rows) {
    if (r.cls === 'capped' && !r.reason) console.log('  ✗ capped 但无 reason:', r.id);
    if (r.cls !== 'capped' && r.reason.includes('超过容差上限')) console.log('  ✗ 非 capped 却写了截断原因:', r.id);
}
console.log('  capped 数', rows.filter(r => r.cls === 'capped').length, '| 有 reason 的 capped', rows.filter(r => r.cls === 'capped' && r.reason).length);
console.log('\n== 容差档位分布');
const buckets = {};
for (const r of rows) { const k = r.tol.toExponential(0); buckets[k] = (buckets[k] || 0) + 1; }
console.log(JSON.stringify(buckets));
