// 深度比较两棵树的结果，报告差异路径与数值差
const a = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
const b = JSON.parse(require('fs').readFileSync(process.argv[3], 'utf8'));
const maxReport = Number(process.argv[4] ?? 20);

const diffs = [];
function walk(x, y, path, scene) {
    if (typeof x === 'number' && typeof y === 'number') {
        if (!Object.is(x, y)) {
            diffs.push({ scene, path, a: x, b: y, abs: Math.abs(x - y), rel: x !== 0 ? Math.abs(x - y) / Math.abs(x) : NaN });
        }
        return;
    }
    if (typeof x !== typeof y || x === null || y === null) {
        if (!Object.is(x, y)) diffs.push({ scene, path, a: x, b: y });
        return;
    }
    if (Array.isArray(x) || Array.isArray(y)) {
        if (!Array.isArray(x) || !Array.isArray(y)) { diffs.push({ scene, path, a: 'array-mismatch', b: 'array-mismatch' }); return; }
        if (x.length !== y.length) diffs.push({ scene, path: path + '.length', a: x.length, b: y.length });
        for (let i = 0; i < Math.min(x.length, y.length); i++) walk(x[i], y[i], `${path}[${i}]`, scene);
        return;
    }
    if (typeof x === 'object') {
        const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
        for (const k of keys) {
            if (!(k in x) || !(k in y)) { diffs.push({ scene, path: `${path}.${k}`, a: x[k] ?? '<missing>', b: y[k] ?? '<missing>' }); continue; }
            walk(x[k], y[k], `${path}.${k}`, scene);
        }
        return;
    }
    if (x !== y) diffs.push({ scene, path, a: x, b: y });
}

for (const scene of Object.keys(a)) walk(a[scene], b[scene], '$', scene);

const byScene = {};
for (const d of diffs) (byScene[d.scene] ??= []).push(d);
console.log('total diff leaves:', diffs.length);
console.log('scenes with diffs:', Object.keys(byScene).length, Object.keys(byScene).join(','));
for (const [scene, list] of Object.entries(byScene).slice(0, maxReport)) {
    console.log(`\n== ${scene} (${list.length} leaves)`);
    for (const d of list.slice(0, 8)) console.log('  ', d.path, JSON.stringify(d.a), '->', JSON.stringify(d.b), d.rel !== undefined ? `rel=${d.rel.toExponential(3)}` : '');
}
