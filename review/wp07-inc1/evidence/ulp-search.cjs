// 定位 projectile 场景 y_t 图表与轨迹摘要差异：对 1-ulp 扰动做暴力搜索
const fs = require('fs');
const crypto = require('crypto');
const ev = JSON.parse(fs.readFileSync('/home/trae/shared/stage4/wp07-inc1/evidence/wp07-solver-golden-baseline.json', 'utf8'));
const results = JSON.parse(fs.readFileSync('/tmp/wp07/res-inc1.json', 'utf8'));

function round12(v) {
    if (!Number.isFinite(v)) return v;
    if (v === 0) return 0;
    const digits = 12 - Math.floor(Math.log10(Math.abs(v))) - 1;
    const f = Math.pow(10, Math.max(-300, Math.min(300, digits)));
    return Math.round(v * f) / f;
}
function canon(v) {
    if (typeof v === 'number') return round12(v);
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) o[k] = canon(v[k]); return o; }
    return v;
}
const sha = v => crypto.createHash('sha256').update(JSON.stringify(canon(v)) ?? 'undefined').digest('hex').slice(0, 32);
const nextUp = x => { const b = new Float64Array([x]); const u = new BigInt64Array(b.buffer); u[0] = x >= 0 ? u[0] + 1n : u[0] - 1n; return b[0]; };
const nextDown = x => { const b = new Float64Array([x]); const u = new BigInt64Array(b.buffer); u[0] = x >= 0 ? u[0] - 1n : u[0] + 1n; return b[0]; };

const scene = 'projectile';
const pts = results[scene].charts.y_t.points;
const target = ev.records[scene].digest.charts.series.y_t.sha;
console.log('当前 sha', sha(pts), '基线 sha', target, '点数', pts.length);
let found = 0;
for (let i = 0; i < pts.length && found < 5; i++) {
    for (const key of ['x', 'y']) {
        const orig = pts[i][key];
        for (const [name, val] of [['+1ulp', nextUp(orig)], ['-1ulp', nextDown(orig)]]) {
            pts[i][key] = val;
            if (sha(pts) === target) { console.log(`命中: index=${i} ${key} ${orig} -> ${val} (${name})`); found++; }
            pts[i][key] = orig;
        }
    }
}
if (!found) console.log('单点 1-ulp 扰动无法复现基线 sha');
