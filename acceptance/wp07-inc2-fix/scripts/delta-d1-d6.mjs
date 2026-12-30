// 说明：脚本读取 dist/index.js，默认路径为已应用 wp07-inc2-fix 补丁的检出；换目录时改下一行的 ROOT 即可。
const ROOT = process.env.REPO ?? '/tmp/fix2';
const { FREE_LAB_CONFIG_CODEC: CODEC, runFreeLab, compareSolvers } = await import(`${ROOT}/physics-core/dist/index.js`);
// Delta 复核：D1（RK4 vs Euler 差异分布 / ulp 距离）、D6（弹跳漂移与告警）

const rec = (n, ok, d) => console.log(`${ok ? 'PASS' : 'FAIL'} | ${n} | ${d}`);

// ── D1 ─────────────────────────────────────────────────────────────────────
const friction = CODEC.normalize({
    bodies: [{ id: 'block', mass: 2, radius: 0.1, position: { x: 0, y: 0.1 }, velocity: { x: 4, y: 0 } }],
    environment: { gravity: { enabled: true, value: 9.8 }, ground: { enabled: true, y: 0, friction: 0.2, restitution: 0 } },
    collisions: { enabled: false, restitution: 0 },
    time: { duration: 3, sampleCount: 300 }
});
const e = runFreeLab(friction, { solver: 'euler', timestamp: '1970-01-01T00:00:00.000Z' });
const r = runFreeLab(friction, { solver: 'rk4', timestamp: '1970-01-01T00:00:00.000Z' });
const ep = e.tracks[0].points;
const rp = r.tracks[0].points;
const differing = [];
let maxAbs = 0;
let maxUlp = 0;
let maxUlpAt = null;
/** 位模式 ulp 距离（同号有限数）：把 double 当整数有序映射后取差 */
function ulpDistance(a, b) {
    if (a === b) return 0;
    const buf = new DataView(new ArrayBuffer(8));
    const key = v => {
        buf.setFloat64(0, v);
        const hi = buf.getInt32(0);
        const lo = buf.getUint32(4);
        const asBig = (BigInt(hi) << 32n) + BigInt(lo);
        return asBig < 0n ? -asBig : asBig;
    };
    const d = key(a) - key(b);
    return Number(d < 0n ? -d : d);
}
for (let i = 0; i < ep.length; i++) {
    const fields = ['x', 'y', 'vx', 'vy'];
    const a = [ep[i].position.x, ep[i].position.y, ep[i].velocity.x, ep[i].velocity.y];
    const b = [rp[i].position.x, rp[i].position.y, rp[i].velocity.x, rp[i].velocity.y];
    let pointDiffers = false;
    for (let k = 0; k < 4; k++) {
        const abs = Math.abs(a[k] - b[k]);
        if (abs > 0) pointDiffers = true;
        if (abs > maxAbs) maxAbs = abs;
        const u = ulpDistance(a[k], b[k]);
        if (u > maxUlp) { maxUlp = u; maxUlpAt = { i, field: fields[k], a: a[k], b: b[k], abs }; }
    }
    if (pointDiffers) differing.push(i);
}
console.log(`点数 ${ep.length}；不同点 ${differing.length}；首个不同索引 ${differing[0]}；前两点是否逐位相同 ${!differing.includes(0) && !differing.includes(1)}`);
console.log(`最大绝对差 ${maxAbs.toExponential(6)}；最大 ulp 距离 ${maxUlp}（@索引 ${maxUlpAt.i} ${maxUlpAt.field}: ${maxUlpAt.a} vs ${maxUlpAt.b}，绝对差 ${maxUlpAt.abs.toExponential(3)}，该值 ulp=${Math.abs(maxUlpAt.a) * Number.EPSILON}）`);
console.log(`Number.EPSILON=${Number.EPSILON}；2 ulp@1.0 = ${2 * Number.EPSILON}`);
rec('D1: 索引 0/1 逐位相同', !differing.includes(0) && !differing.includes(1), `不同点索引：${differing.join(',')}`);
rec('D1: 从索引 2 起共 14/301 点不同', differing[0] === 2 && differing.length === 14, `实测 ${differing.length}/301，首差 ${differing[0]}`);
rec('D1: 最大绝对差 = 2.22e-16', Math.abs(maxAbs - 2.22e-16) < 1e-18, `${maxAbs.toExponential(3)}`);
rec('D1: 逐分量位模式 ulp 距离最大值 ≤ 2', maxUlp <= 2, `maxUlp=${maxUlp}（若 >2 则"2 ulp"是放水）`);

const cmp = compareSolvers(friction, { substeps: [1, 2, 4, 8, 16] });
for (const s of ['euler', 'rk4']) {
    const o = cmp.convergence.find(x => x.solver === s).observedOrders;
    console.log(`  ${s} orders=${JSON.stringify(o.map(v => (v === null ? null : Number(v.toFixed(6)))))}`);
    rec(`D1: ${s} 阶数均落在 1.000±0.01`, o.slice(1).every(v => Math.abs(v - 1) < 0.01), `min|Δ|=${Math.min(...o.slice(1).map(v => Math.abs(v - 1))).toExponential(2)} max|Δ|=${Math.max(...o.slice(1).map(v => Math.abs(v - 1))).toExponential(2)}`);
}
// 误差是否 12 位一致（测试断言）
for (const level of [1, 2, 4, 8, 16]) {
    const ec = cmp.cases.find(c => c.solver === 'euler' && c.substeps === level);
    const rc = cmp.cases.find(c => c.solver === 'rk4' && c.substeps === level);
    console.log(`  substeps=${level}: euler err=${ec.maxPositionError.toExponential(6)} rk4 err=${rc.maxPositionError.toExponential(6)} 相对差=${(Math.abs(ec.maxPositionError - rc.maxPositionError) / ec.maxPositionError).toExponential(2)}`);
}

// ── D6 ─────────────────────────────────────────────────────────────────────
const bounce = CODEC.normalize({
    bodies: [{ id: 'ball', mass: 1, radius: 0.1, position: { x: 0, y: 5 }, velocity: { x: 0, y: 0 } }],
    environment: { gravity: { enabled: true, value: 9.8 }, ground: { enabled: true, y: 0, friction: 0, restitution: 1 } },
    collisions: { enabled: false, restitution: 0 },
    time: { duration: 10, sampleCount: 2000 }
});
console.log('\n--- D6 弹性弹跳能量 ---');
const rows = [];
for (const solver of ['euler', 'rk4']) {
    for (const sub of [1, 2, 4, 8, 16]) {
        const res = runFreeLab(bounce, { solver, substeps: sub });
        const E = res.tracks[0].points.map(p => p.kineticEnergy + p.potentialEnergy);
        const e0 = E[0], e1 = E[E.length - 1];
        let increases = 0, decreases = 0;
        for (let i = 1; i < E.length; i++) (E[i] > E[i - 1] ? increases++ : E[i] < E[i - 1] ? decreases++ : 0);
        rows.push({ solver, sub, e0, e1, rel: (e1 - e0) / e0, drift: Math.max(...E.map(v => Math.abs(v - e0))), increases, decreases, conserved: res.diagnostics.conservedQuantities[0].conserved, warn: res.diagnostics.warnings[0] ?? '' });
    }
}
for (const x of rows) {
    console.log(`  ${x.solver} sub=${String(x.sub).padStart(2)} E0=${x.e0.toFixed(4)} E末=${x.e1.toFixed(4)} 相对=${(x.rel * 100).toFixed(3)}% maxDrift=${x.drift.toFixed(4)} 上升段=${x.increases} 下降段=${x.decreases} conserved=${x.conserved}`);
}
const coarse = rows.filter(x => x.solver === 'rk4' && x.sub === 1)[0];
const fine = rows.filter(x => x.solver === 'rk4' && x.sub === 16)[0];
rec('D6: 最粗档相对漂移 ≤10%', Math.abs(coarse.rel) <= 0.1, `${(coarse.rel * 100).toFixed(3)}%`);
rec('D6: 加密 16 倍后漂移至少降 3 倍', coarse.drift / fine.drift >= 3, `${coarse.drift.toFixed(4)} → ${fine.drift.toFixed(4)}，比 ${(coarse.drift / fine.drift).toFixed(2)}`);
rec('D6: 漂移序列单调（每档都下降）', rows.filter(x => x.solver === 'rk4').every((x, i, a) => i === 0 || x.drift < a[i - 1].drift), rows.filter(x => x.solver === 'rk4').map(x => x.drift.toFixed(4)).join(' / '));
rec('D6: 单次运行内能量"非单调"（存在上升段）', rows.every(x => x.increases > 0), rows.map(x => x.increases).join('/'));
console.log('  warning 文案:', JSON.stringify(coarse.warn));
