// 对比两份 golden 基线：逐场景逐采样点计算最大相对偏差
import { readFileSync } from 'node:fs';
const a = JSON.parse(readFileSync('/tmp/base-golden-fa8d487.json', 'utf8')); // fa8d487 原始
const b = JSON.parse(readFileSync('/workspace/physical-modelvis-1humw2ps/visualization/tests/accuracy/fixtures/wp07-solver-golden.json', 'utf8')); // 补丁树

const num = v => (typeof v === 'number' ? v : 0);
function maxRel(x, y) {
    let m = 0;
    const walk = (p, q, path) => {
        if (typeof p === 'number' && typeof q === 'number') {
            const d = Math.abs(p - q) / Math.max(1, Math.abs(p), Math.abs(q));
            if (d > m) m = d;
            return;
        }
        if (Array.isArray(p) && Array.isArray(q)) {
            for (let i = 0; i < Math.max(p.length, q.length); i++) walk(p[i], q[i], path);
            return;
        }
        if (p && q && typeof p === 'object' && typeof q === 'object') {
            for (const k of Object.keys(p)) walk(p[k], q[k], path + '.' + k);
        }
    };
    walk(x, y, '');
    return m;
}

const scenes = Object.keys(b.records);
let diff = [];
for (const s of scenes) {
    const ra = a.records[s];
    const rb = b.records[s];
    if (!ra) { diff.push({ scene: s, note: 'fa8d487 无此场景' }); continue; }
    const rel = maxRel(ra, rb);
    if (rel > 1e-12) diff.push({ scene: s, rel, tol: rb.tol, model: rb.model, cls: ra.class });
}
console.log('场景数:', scenes.length);
console.log('偏差 > 1e-12 的场景:', diff.length);
for (const d of diff) console.log('  ', d.scene, '| model', d.model, '| maxRel', d.rel?.toExponential(3), '| tol', d.tol, '| class', d.cls);
