// 复核报告 §5 的实测数字（用报告自己的 fixture，检查数字是否如实）
import { FREE_LAB_CONFIG_CODEC as CODEC, compareSolvers, runFreeLab, freeLabConfigHash } from '/workspace/physical-modelvis-1humw2ps/physics-core/dist/index.js';

const shm = CODEC.normalize({
    bodies: [{ id: 'b1', mass: 1, radius: 0.02, position: { x: 0.5, y: 0 }, velocity: { x: 0, y: 0 } }],
    springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: 4, naturalLength: 0.3, damping: 0 }],
    constraints: [],
    environment: {
        gravity: { enabled: false, value: 0 },
        damping: { enabled: false, coefficient: 0 },
        ground: { enabled: false, y: 0, friction: 0, restitution: 0 }
    },
    collisions: { enabled: false, restitution: 0 },
    time: { duration: Math.PI, sampleCount: 60 }
});

const cmp = compareSolvers(shm, { substeps: [1, 2, 4, 8, 16] });
console.log('branch', cmp.reference.branch);
for (const c of cmp.convergence) {
    console.log(
        c.solver,
        'orders',
        JSON.stringify(c.observedOrders.map(v => (v === null ? null : Number(v.toFixed(4)))))
    );
}
const c1 = cmp.cases.find(x => x.solver === 'euler' && x.substeps === 1);
const c2 = cmp.cases.find(x => x.solver === 'rk4' && x.substeps === 1);
console.log('substeps=1 euler', c1.maxPositionError.toExponential(4), 'rk4', c2.maxPositionError.toExponential(4));
console.log('ratio (euler/rk4) =', (c1.maxPositionError / c2.maxPositionError).toExponential(3));
console.log('ranking', JSON.stringify(cmp.ranking.map(r => [r.solver, r.rank, Number(r.maxPositionError.toExponential(3))])));

// 数值解周期对照：解析参考 T=π（ω=2），RK4 substeps=4 与 Euler 的过零时刻对比
const period = Math.PI;
for (const [solver, sub] of [['rk4', 4], ['euler', 4], ['rk4', 1], ['euler', 1]]) {
    const r = runFreeLab(shm, { solver, substeps: sub, timestamp: '1970-01-01T00:00:00.000Z' });
    const pts = r.tracks[0].points;
    // 找第一次 x 回到 0.3（平衡位置）的时刻，理论 t = T/4 = π/4
    let tCross = null;
    for (let i = 1; i < pts.length; i++) {
        if (pts[i - 1].position.x > 0.3 && pts[i].position.x <= 0.3) {
            const a = pts[i - 1], b = pts[i];
            const w = (a.position.x - 0.3) / (a.position.x - b.position.x);
            tCross = a.t + (b.t - a.t) * w;
            break;
        }
    }
    console.log(`${solver} substeps=${sub} 首次过平衡位置 t=${tCross?.toFixed(6)} 理论 π/4=${(period / 4).toFixed(6)} 误差=${(tCross - period / 4).toExponential(3)}`);
}
console.log('configHash', freeLabConfigHash(shm));
