/* 逐字节对比：合并树（WP04+WP05）与 WP04 基线树的 2D 板书截图 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const A = process.argv[2];
const B = process.argv[3];

const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const list = dir => fs.readdirSync(dir).filter(f => f.endsWith('.png')).sort();

const a = list(A);
const b = new Set(list(B));
const rows = [];
for (const file of a) {
    const ha = hash(path.join(A, file));
    const hb = b.has(file) ? hash(path.join(B, file)) : null;
    rows.push({ file, same: ha === hb, ha: ha.slice(0, 16), hb: hb ? hb.slice(0, 16) : null });
}
const same = rows.filter(r => r.same).length;
const diff = rows.filter(r => !r.same);
console.log(`对比 ${rows.length} 张 · 一致 ${same} · 不一致 ${diff.length}`);
for (const d of diff) console.log(`  DIFF ${d.file} ${d.ha} vs ${d.hb}`);
const out = process.env.OUT;
if (out) fs.writeFileSync(out, JSON.stringify({ a: A, b: B, total: rows.length, same, diff, rows }, null, 2));
