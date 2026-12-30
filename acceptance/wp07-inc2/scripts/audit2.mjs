// 补充独立复算：钉死支座碰撞、非共线两体碰撞几何、终端速度、弹性弹跳能量
import { FREE_LAB_CONFIG_CODEC as CODEC, runFreeLab } from '/workspace/physical-modelvis-1humw2ps/physics-core/dist/index.js';

const out = [];
const rec = (n, ok, d) => { out.push({ n, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'} | ${n} | ${d}`); };
const near = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));
const cfg = o => CODEC.normalize({
    bodies: o.bodies, springs: o.springs ?? [], constraints: o.constraints ?? [],
    environment: {
        gravity: o.gravity === null ? { enabled: false, value: 0 } : { enabled: true, value: o.gravity ?? 9.8 },
        damping: { enabled: (o.damping ?? 0) > 0, coefficient: o.damping ?? 0 },
        ground: o.ground === null ? { enabled: false } : { enabled: true, y: o.ground?.y ?? 0, friction: o.ground?.friction ?? 0, restitution: o.ground?.restitution ?? 0 }
    },
    collisions: { enabled: o.collide ?? false, restitution: o.restitution ?? 0 },
    time: { duration: o.duration, sampleCount: o.sampleCount }
});

// (b) 与钉死支座的弹性碰撞：v' = -e·v
{
    const v = 3, e = 1;
    const c = cfg({
        bodies: [
            { id: 'a', mass: 1, radius: 0.1, position: { x: 0, y: 1 }, velocity: { x: v, y: 0 } },
            { id: 'wall', mass: 1, radius: 0.1, position: { x: 1, y: 1 }, velocity: { x: 0, y: 0 } }
        ],
        constraints: [{ body: 'a', kind: 'horizontal-guide' }, { body: 'wall', kind: 'pin' }],
        gravity: null, ground: null, collide: true, restitution: e, duration: 1, sampleCount: 100
    });
    const r = runFreeLab(c);
    const last = r.tracks[0].points.at(-1).velocity.x;
    const wall = r.tracks[1].points.at(-1).velocity.x;
    rec('与钉死支座弹性碰撞：v′=-e·v=-3，支座不动', near(last, -3, 1e-12) && wall === 0, `v′= ${last}, 支座 v=${wall}`);
}

// (c) 非共线两体碰撞几何：Δy≠0 时接触水平间距 = √((r1+r2)²−Δy²)
{
    const rA = 0.1, rB = 0.1, dy = 0.1;
    const contactX = Math.sqrt((rA + rB) ** 2 - dy ** 2); // 0.17320508…
    const xA = 0, xB = 1, v = 4;
    const tStar = (xB - xA - contactX) / v;
    const c = cfg({
        bodies: [
            { id: 'a', mass: 1, radius: rA, position: { x: xA, y: 1 }, velocity: { x: v, y: 0 } },
            { id: 'b', mass: 1, radius: rB, position: { x: xB, y: 1 + dy }, velocity: { x: 0, y: 0 } }
        ],
        constraints: [{ body: 'a', kind: 'horizontal-guide' }, { body: 'b', kind: 'horizontal-guide' }],
        gravity: null, ground: null, collide: true, restitution: 1, duration: 1, sampleCount: 400
    });
    const r = runFreeLab(c);
    const ev = r.events.find(x => x.kind === 'collision');
    rec('非共线两体碰撞时刻 t*=(Δx−√((r₁+r₂)²−Δy²))/v', ev !== undefined && near(ev.t, tStar, 1e-12), `实测 ${ev?.t} 复算 ${tStar}`);
    const pA = r.tracks[0].points.at(-1).velocity.x;
    const pB = r.tracks[1].points.at(-1).velocity.x;
    rec('非共线弹性碰撞：等质量交换速度 v_A′=0、v_B′=4', near(pA, 0, 1e-12) && near(pB, 4, 1e-12), `${pA}, ${pB}`);
}

// (d) 数值分支的两体碰撞：动量守恒 + 恢复系数（与解析事件分离）
{
    const c = cfg({
        bodies: [
            { id: 'a', mass: 2, radius: 0.1, position: { x: 0, y: 1 }, velocity: { x: 3, y: 0 } },
            { id: 'b', mass: 1, radius: 0.1, position: { x: 1.5, y: 1 }, velocity: { x: -1, y: 0 } }
        ],
        constraints: [{ body: 'a', kind: 'horizontal-guide' }, { body: 'b', kind: 'horizontal-guide' }],
        gravity: null, ground: null, collide: true, restitution: 0.8, duration: 1, sampleCount: 200
    });
    const r = runFreeLab(c, { solver: 'rk4', substeps: 8 });
    const va = r.tracks[0].points.at(-1).velocity.x;
    const vb = r.tracks[1].points.at(-1).velocity.x;
    const pBefore = 2 * 3 + 1 * -1; // 5
    const pAfter = 2 * va + vb;
    // 恢复系数定义：分离速度 = e × 接近速度 → 4 = 0.8 × 4
    // 解析：v_a′= ( (m1-e·m2) v1 + (1+e) m2 v2 )/(m1+m2)
    const v1 = 3, v2 = -1, m1 = 2, m2 = 1, e = 0.8;
    const vaExact = ((m1 - e * m2) * v1 + (1 + e) * m2 * v2) / (m1 + m2);
    const vbExact = ((m2 - e * m1) * v2 + (1 + e) * m1 * v1) / (m1 + m2);
    rec('数值两体碰撞：动量守恒 p=5', near(pAfter, pBefore, 1e-9), `前 ${pBefore} 后 ${pAfter}`);
    rec('数值两体碰撞：速度与恢复系数公式一致（<1e-6）', Math.abs(va - vaExact) < 1e-6 && Math.abs(vb - vbExact) < 1e-6, `实测 ${va.toFixed(6)}, ${vb.toFixed(6)}；复算 ${vaExact.toFixed(6)}, ${vbExact.toFixed(6)}`);
}

// (e) 线性阻尼终端速度 v_t = mg/c
{
    const m = 2, g = 9.8, c = 0.5;
    const vTerm = (m * g) / c; // 39.2 m/s
    const cf = cfg({
        bodies: [{ id: 'b1', mass: m, radius: 0.1, position: { x: 0, y: 5000 }, velocity: { x: 0, y: 0 } }],
        gravity: g, damping: c, ground: null, duration: 60, sampleCount: 600
    });
    const r = runFreeLab(cf);
    const v = -r.tracks[0].points.at(-1).velocity.y;
    rec('线性阻尼终端速度 v_t=mg/c=39.2 m/s（解析，t=60 s 时 e^(-λt)=3e-7 尚未完全收敛）', Math.abs(v - vTerm) / vTerm < 1e-6, `t=60s 时 v=${v.toFixed(9)}，复算 ${vTerm}`);
    const rn = runFreeLab(cf, { solver: 'rk4', substeps: 4 });
    const vn = -rn.tracks[0].points.at(-1).velocity.y;
    rec('线性阻尼终端速度（RK4 数值）误差 <0.1%', Math.abs(vn - vTerm) / vTerm < 1e-3, `v=${vn.toFixed(6)}，相对误差 ${(Math.abs(vn - vTerm) / vTerm * 100).toFixed(4)}%`);
}

// (f) 弹性弹跳（e=1）：事件钳制带来的 O(h) 能量注入——按"是否随 substeps 收敛 + 诊断是否如实报警"判定
{
    const g = 9.8, h0 = 5;
    const c = cfg({
        bodies: [{ id: 'ball', mass: 1, radius: 0.1, position: { x: 0, y: h0 }, velocity: { x: 0, y: 0 } }],
        gravity: g, ground: { y: 0, friction: 0, restitution: 1 }, collide: false, duration: 10, sampleCount: 2000
    });
    for (const [solver, sub] of [['rk4', 4], ['euler', 4]]) {
        const r = runFreeLab(c, { solver, substeps: sub });
        const e0 = r.diagnostics.energy.initial;
        const e1 = r.diagnostics.energy.final;
        const rel = Math.abs(e1 - e0) / e0;
        const flagged = r.diagnostics.conservedQuantities[0].conserved === false && r.diagnostics.warnings.length > 0;
        rec(`弹性弹跳 ${solver}(substeps=${sub}) 10 s 能量漂移 ${(rel * 100).toFixed(3)}% 被诊断如实标记（conserved=false + warning）`, flagged, `E0=${e0.toFixed(4)} E末=${e1.toFixed(4)}；warning="${String(r.diagnostics.warnings[0]).slice(0, 40)}…"`);
    }
    const drifts = [1, 2, 4, 8, 16, 32].map(sub => {
        const r = runFreeLab(c, { solver: 'rk4', substeps: sub });
        return r.diagnostics.energy.final - r.diagnostics.energy.initial;
    });
    const ratios = drifts.slice(1).map((d, i) => drifts[i] / d);
    rec('弹性弹跳能量注入随 substeps 单调下降（收敛，非恒定偏差）',
        drifts.every((d, i) => i === 0 || d < drifts[i - 1]),
        `substeps 1→32 的注入量 ${drifts.map(d => d.toFixed(4)).join(' / ')} J；相邻比值 ${ratios.map(x => x.toFixed(2)).join(', ')}`);
}

// (g) 三态：pin 静态分支
{
    const c = cfg({
        bodies: [{ id: 'fixed', mass: 1, radius: 0.1, position: { x: 2, y: 3 }, velocity: { x: 5, y: 5 } }],
        constraints: [{ body: 'fixed', kind: 'pin' }], gravity: 9.8, ground: null, duration: 1, sampleCount: 10
    });
    const r = runFreeLab(c);
    const p = r.tracks[0].points.at(-1);
    rec('pin 静态分支：位置/速度恒为初值（速度被约束归零）', p.position.x === 2 && p.position.y === 3 && p.velocity.x === 0 && p.velocity.y === 0, JSON.stringify(p.position) + ',' + JSON.stringify(p.velocity));
}

const bad = out.filter(o => !o.ok);
console.log(`\n补充复算：${out.length - bad.length}/${out.length} PASS`);
