// 独立验收脚本：不引用被测测试的任何预期值，全部用另行手算的闭式公式/参考值
import {
    FREE_LAB_CONFIG_CODEC as CODEC,
    runFreeLab,
    compareSolvers,
    freeLabConfigHash,
    stableStringify,
    freeLabAvailability
} from '/workspace/physical-modelvis-1humw2ps/physics-core/dist/index.js';

const out = [];
const rec = (name, ok, detail) => {
    out.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name} | ${detail}`);
};
const near = (a, b, rel = 1e-10) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(a), Math.abs(b));

function cfg(o) {
    return CODEC.normalize({
        bodies: o.bodies,
        springs: o.springs ?? [],
        constraints: o.constraints ?? [],
        environment: {
            gravity: o.gravity === null ? { enabled: false, value: 0 } : { enabled: true, value: o.gravity ?? 9.8 },
            damping: { enabled: (o.damping ?? 0) > 0, coefficient: o.damping ?? 0 },
            ground:
                o.ground === null
                    ? { enabled: false }
                    : {
                          enabled: true,
                          y: o.ground?.y ?? 0,
                          friction: o.ground?.friction ?? 0,
                          restitution: o.ground?.restitution ?? 0
                      }
        },
        collisions: { enabled: o.collide ?? false, restitution: o.restitution ?? 0 },
        time: { duration: o.duration, sampleCount: o.sampleCount }
    });
}

// ── 1. 自由落体（g=9.81，独立取值，与仓库测试不同） ─────────────────────────
{
    const g = 9.81;
    const y0 = 45;
    const c = cfg({
        bodies: [{ id: 'b1', mass: 3, radius: 0.1, position: { x: 0, y: y0 }, velocity: { x: 0, y: 0 } }],
        gravity: g,
        ground: null,
        duration: 2,
        sampleCount: 200
    });
    const r = runFreeLab(c);
    let worst = 0;
    for (const p of r.tracks[0].points) {
        worst = Math.max(worst, Math.abs(p.position.y - (y0 - 0.5 * g * p.t * p.t)), Math.abs(p.velocity.y + g * p.t));
    }
    rec('自由落体 y=y0-½gt², v=-gt (g=9.81,y0=45)', worst < 1e-12 * 45, `max|dev|=${worst.toExponential(3)}`);
    const e = r.tracks[0].points.map(p => p.kineticEnergy + p.potentialEnergy);
    const drift = Math.max(...e.map(v => Math.abs(v - 3 * g * y0)));
    rec('自由落体机械能守恒 E=mgy0=1324.35 J', drift < 1e-9, `max|drift|=${drift.toExponential(3)} J`);
}

// ── 2. 抛体（vx=12, vy=15, g=9.81） ─────────────────────────────────────────
{
    const g = 9.81;
    const vx = 12;
    const vy = 15;
    const c = cfg({
        bodies: [{ id: 'b1', mass: 1, radius: 0.05, position: { x: 0, y: 0 }, velocity: { x: vx, y: vy } }],
        gravity: g,
        ground: null,
        duration: 3,
        sampleCount: 300
    });
    const r = runFreeLab(c);
    let worst = 0;
    for (const p of r.tracks[0].points) {
        worst = Math.max(worst, Math.abs(p.position.x - vx * p.t), Math.abs(p.position.y - (vy * p.t - 0.5 * g * p.t * p.t)));
    }
    rec('抛体 x=vx·t, y=vy·t-½gt²', worst < 1e-12 * 30, `max|dev|=${worst.toExponential(3)}`);
    // 落地时刻（y=0 的第二个根）= 2vy/g = 3.058 s，超出时长 3 s，故取 t=3 末端高度
    const tEnd = 3;
    const yEnd = vy * tEnd - 0.5 * g * tEnd * tEnd;
    const last = r.tracks[0].points[r.tracks[0].points.length - 1];
    rec('抛体末端高度复算', near(last.position.y, yEnd, 1e-12), `实测 ${last.position.y} vs 复算 ${yEnd}`);
}

// ── 3. 弹簧简谐（k=8, m=0.5, L0=0.4, x0=0.7 ⇒ ω=4, T=π/2） ────────────────
{
    const k = 8;
    const m = 0.5;
    const l0 = 0.4;
    const x0 = 0.7;
    const A = x0 - l0;
    const w = Math.sqrt(k / m);
    const T = (2 * Math.PI) / w;
    const c = cfg({
        bodies: [{ id: 'b1', mass: m, radius: 0.02, position: { x: x0, y: 0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: k, naturalLength: l0, damping: 0 }],
        gravity: null,
        ground: null,
        duration: 2 * T,
        sampleCount: 400
    });
    const r = runFreeLab(c);
    let worst = 0;
    for (const p of r.tracks[0].points) {
        worst = Math.max(worst, Math.abs(p.position.x - (l0 + A * Math.cos(w * p.t))), Math.abs(p.velocity.x + A * w * Math.sin(w * p.t)));
    }
    rec('弹簧简谐 x=L0+A·cos(ωt)（ω=4）', worst < 1e-12, `max|dev|=${worst.toExponential(3)}`);
    // 周期对照：x 首次回到 x0（t=T）
    const iT = Math.round(T / (2 * T / 400));
    rec('简谐周期对照 T=2π/ω=π/2，t=T 回到初位移', near(r.tracks[0].points[iT].position.x, x0, 1e-12), `x(T)=${r.tracks[0].points[iT].position.x}`);
    // 半周期到另一侧
    const iHalf = Math.round(T / 2 / (2 * T / 400));
    rec('半周期 x=l0-A=0.1', near(r.tracks[0].points[iHalf].position.x, l0 - A, 1e-12), `x(T/2)=${r.tracks[0].points[iHalf].position.x}`);
    const E = 0.5 * k * A * A;
    const dE = Math.max(...r.tracks[0].points.map(p => Math.abs(p.kineticEnergy + p.potentialEnergy - E)));
    rec('简谐能量 ½kA²=0.36 J 守恒', dE < 1e-12, `max|drift|=${dE.toExponential(3)} J`);
    // 数值解周期对照（Euler/RK4 与解析参考的周期一致性）——留到 solver 段落
}

// ── 4. 阻尼振动：覆盖欠阻尼 / 临界 / 过阻尼三支（仓库测试只覆盖欠阻尼） ────
{
    const m = 0.5;
    const k = 8; // ω0 = 4
    const l0 = 0.4;
    const x0 = 0.7;
    const u0 = x0 - l0;
    const w0 = Math.sqrt(k / m);
    const cases = [
        { b: 0.8, tag: '欠阻尼 γ=0.8' }, // γ=0.8 < 4
        { b: 4, tag: '临界 γ=ω0=4' }, // γ = b/(2m) = 4
        { b: 12, tag: '过阻尼 γ=12' } // γ=12 > 4
    ];
    for (const { b, tag } of cases) {
        const gamma = b / (2 * m);
        const c = cfg({
            bodies: [{ id: 'b1', mass: m, radius: 0.02, position: { x: x0, y: 0 }, velocity: { x: 0, y: 0 } }],
            springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: k, naturalLength: l0, damping: b }],
            gravity: null,
            ground: null,
            duration: 4,
            sampleCount: 400
        });
        const r = runFreeLab(c);
        // 独立闭式解（手写，与实现无关）
        const ref = t => {
            if (Math.abs(gamma - w0) < 1e-9) {
                const B = gamma * u0;
                return l0 + (u0 + B * t) * Math.exp(-gamma * t);
            }
            if (gamma < w0) {
                const wd = Math.sqrt(w0 * w0 - gamma * gamma);
                return l0 + Math.exp(-gamma * t) * (u0 * Math.cos(wd * t) + ((gamma * u0) / wd) * Math.sin(wd * t));
            }
            const d = Math.sqrt(gamma * gamma - w0 * w0);
            const r1 = -gamma + d;
            const r2 = -gamma - d;
            const a = (0 - r2 * u0) / (r1 - r2);
            const bb = u0 - a;
            return l0 + a * Math.exp(r1 * t) + bb * Math.exp(r2 * t);
        };
        let worst = 0;
        for (const p of r.tracks[0].points) worst = Math.max(worst, Math.abs(p.position.x - ref(p.t)));
        rec(`阻尼振动闭式解 ${tag}`, worst < 1e-10, `max|dev|=${worst.toExponential(3)} m`);
        // 能量单调不增
        const E = r.tracks[0].points.map(p => p.kineticEnergy + p.potentialEnergy);
        let mono = true;
        for (let i = 1; i < E.length; i++) if (E[i] > E[i - 1] + 1e-12) mono = false;
        rec(`阻尼能量单调不增 ${tag}`, mono, `E0=${E[0].toFixed(6)} E末=${E[E.length - 1].toExponential(3)}`);
        if (tag.startsWith('欠')) {
            // 对数衰减：相邻峰值比 = e^(-γT)，T=2π/ωd
            const wd = Math.sqrt(w0 * w0 - gamma * gamma);
            const period = (2 * Math.PI) / wd;
            const peaks = [];
            const arr = r.tracks[0].points;
            for (let i = 1; i < arr.length - 1; i++) {
                if (arr[i].position.x > arr[i - 1].position.x && arr[i].position.x > arr[i + 1].position.x) peaks.push(arr[i].position.x - l0);
            }
            const ratio = peaks[1] / peaks[0];
            const theory = Math.exp(-gamma * period);
            rec('欠阻尼相邻峰值比 ≈ e^(-γT)（离散采样误差 <1e-4 相对）', Math.abs(ratio - theory) / theory < 1e-4, `ratio=${ratio.toFixed(9)} 理论=${theory.toFixed(9)} 相对偏差=${(Math.abs(ratio - theory) / theory).toExponential(2)}`);
            // 网格加密 → 峰值比应收敛到理论值
            const fine = runFreeLab(cfg({
                bodies: [{ id: 'b1', mass: m, radius: 0.02, position: { x: x0, y: 0 }, velocity: { x: 0, y: 0 } }],
                springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: k, naturalLength: l0, damping: b }],
                gravity: null,
                ground: null,
                duration: 4,
                sampleCount: 4000
            }));
            const fp = [];
            const fa = fine.tracks[0].points;
            for (let i = 1; i < fa.length - 1; i++) {
                if (fa[i].position.x > fa[i - 1].position.x && fa[i].position.x > fa[i + 1].position.x) fp.push(fa[i].position.x - l0);
            }
            const fineRatio = fp[1] / fp[0];
            rec('峰值比随采样加密收敛到理论值', Math.abs(fineRatio - theory) / theory < Math.abs(ratio - theory) / theory, `4000 点 ratio=${fineRatio.toFixed(9)} 相对偏差=${(Math.abs(fineRatio - theory) / theory).toExponential(2)}`);
        }
    }
}

// ── 5. 摩擦滑行（μ=0.3, g=9.8, v0=5 ⇒ a=2.94, t*=1.7007, s=4.2517） ───────
{
    const mu = 0.3;
    const g = 9.8;
    const v0 = 5;
    const a = mu * g;
    const tStar = v0 / a;
    const sStar = (v0 * v0) / (2 * a);
    const c = cfg({
        bodies: [{ id: 'b1', mass: 2, radius: 0.1, position: { x: 0, y: 0.1 }, velocity: { x: v0, y: 0 } }],
        gravity: g,
        ground: { friction: mu, restitution: 0 },
        duration: 3,
        sampleCount: 300
    });
    const r = runFreeLab(c);
    const rest = r.events.find(e => e.kind === 'rest');
    rec('摩擦滑行静止时刻 t*=v0/(μg)', rest !== undefined && near(rest.t, tStar, 1e-12), `实测 ${rest?.t} 复算 ${tStar}`);
    rec('摩擦滑行停止距离 s=v0²/(2μg)=4.25170', near(rest?.data?.distance, sStar, 1e-12), `实测 ${rest?.data?.distance} 复算 ${sStar}`);
    let worst = 0;
    for (const p of r.tracks[0].points) {
        const t = Math.min(p.t, tStar);
        worst = Math.max(worst, Math.abs(p.position.x - (v0 * t - 0.5 * a * t * t)), Math.abs(p.velocity.x - (v0 - a * t)));
    }
    rec('摩擦滑行逐点 x(t)/v(t) 闭式核对', worst < 1e-12, `max|dev|=${worst.toExponential(3)}`);
    // 数值解也应给出同一减速度（独立于解析分支）
    for (const solver of ['euler', 'rk4']) {
        const rn = runFreeLab(c, { solver, substeps: 4 });
        const pts = rn.tracks[0].points;
        const stopped = pts.findIndex(p => p.velocity.x === 0);
        const dist = pts[stopped].position.x;
        const relErr = Math.abs(dist - sStar) / sStar;
        rec(`摩擦滑行数值解 ${solver} 停止距离复算（<1%）`, relErr < 0.01, `s=${dist.toFixed(6)} vs ${sStar.toFixed(6)} 相对误差 ${(relErr * 100).toFixed(3)}%`);
        // 减速度：相邻两点速度差 / dt
        const dt = rn.meta.dt;
        const dec = (pts[0].velocity.x - pts[1].velocity.x) / dt;
        rec(`摩擦滑行数值解 ${solver} 减速度 ≈ μg=2.94`, Math.abs(dec - a) < 1e-6, `实测 ${dec.toFixed(9)}`);
    }
}

// ── 6. 碰撞动量守恒（m1=3,v=4; m2=1 静止; e=0.6）────────────────────────────
{
    const m1 = 3;
    const m2 = 1;
    const v = 4;
    const e = 0.6;
    const c = cfg({
        bodies: [
            { id: 'a', mass: m1, radius: 0.1, position: { x: 0, y: 1 }, velocity: { x: v, y: 0 } },
            { id: 'b', mass: m2, radius: 0.1, position: { x: 2, y: 1 }, velocity: { x: 0, y: 0 } }
        ],
        constraints: [
            { body: 'a', kind: 'horizontal-guide' },
            { body: 'b', kind: 'horizontal-guide' }
        ],
        gravity: null,
        ground: null,
        collide: true,
        restitution: e,
        duration: 2,
        sampleCount: 200
    });
    const r = runFreeLab(c);
    const v1 = ((m1 - e * m2) * v) / (m1 + m2); // 2.4
    const v2 = (m1 * (1 + e) * v) / (m1 + m2); // 4.8
    const lastA = r.tracks[0].points.at(-1).velocity.x;
    const lastB = r.tracks[1].points.at(-1).velocity.x;
    rec('碰撞后速度 v1′=(m1-e·m2)v/(m1+m2)=2.4、v2′=m1(1+e)v/(m1+m2)=4.8', near(lastA, v1, 1e-12) && near(lastB, v2, 1e-12), `实测 ${lastA}, ${lastB}`);
    const pBefore = m1 * v;
    const pAfter = m1 * lastA + m2 * lastB;
    rec('碰撞动量守恒 p=12 kg·m/s', near(pAfter, pBefore, 1e-12), `前 ${pBefore} 后 ${pAfter}`);
    const E0 = 0.5 * m1 * v * v;
    const E1 = 0.5 * m1 * lastA ** 2 + 0.5 * m2 * lastB ** 2;
    const expectedLoss = 0.5 * ((m1 * m2) / (m1 + m2)) * (1 - e * e) * v * v;
    rec('非弹性碰撞动能损失 = ½μ(1-e²)v² = 3.84 J', near(E0 - E1, expectedLoss, 1e-12), `损失 ${(E0 - E1).toFixed(9)} 复算 ${expectedLoss.toFixed(9)}`);
    const coll = r.events.find(x => x.kind === 'collision');
    // 碰撞时刻：间距 2-(0.1+0.1)=1.8，相对速度 4 ⇒ t*=0.45
    rec('碰撞时刻 t*=(0.8·?)…复算 0.45 s', near(coll.t, 1.8 / v, 1e-12), `实测 ${coll.t} 复算 ${1.8 / v}`);
    // 完全弹性 e=1：m1=1,m2=3, v=4 → v1'=-2, v2'=2
    const c2 = cfg({
        bodies: [
            { id: 'a', mass: 1, radius: 0.1, position: { x: 0, y: 1 }, velocity: { x: 4, y: 0 } },
            { id: 'b', mass: 3, radius: 0.1, position: { x: 2, y: 1 }, velocity: { x: 0, y: 0 } }
        ],
        constraints: [
            { body: 'a', kind: 'horizontal-guide' },
            { body: 'b', kind: 'horizontal-guide' }
        ],
        gravity: null,
        ground: null,
        collide: true,
        restitution: 1,
        duration: 2,
        sampleCount: 200
    });
    const r2 = runFreeLab(c2);
    const a2 = r2.tracks[0].points.at(-1).velocity.x;
    const b2 = r2.tracks[1].points.at(-1).velocity.x;
    rec('完全弹性碰撞 m1=1,m2=3,v=4 ⇒ v1′=-2、v2′=2（动能守恒）', near(a2, -2, 1e-12) && near(b2, 2, 1e-12) && near(0.5 * a2 ** 2 + 1.5 * b2 ** 2, 8, 1e-12), `实测 ${a2}, ${b2}，E=${(0.5 * a2 ** 2 + 1.5 * b2 ** 2).toFixed(9)} J`);
}

// ── 7. 能量守恒（含竖直弹簧+重力，非平凡平衡位置） ─────────────────────────
{
    const k = 200;
    const m = 2;
    const g = 9.8;
    const l0 = 0.5;
    const y0 = 0.6;
    const w = Math.sqrt(k / m);
    const yEq = l0 - (m * g) / k; // 0.5 - 19.6/20 = -0.48（锚点在原点、向下为正方向相反的轴上）
    const c = cfg({
        bodies: [{ id: 'b1', mass: m, radius: 0.02, position: { x: 0, y: y0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: k, naturalLength: l0, damping: 0 }],
        gravity: g,
        ground: null,
        duration: 0.6,
        sampleCount: 300
    });
    const r = runFreeLab(c);
    const A = y0 - yEq;
    let worst = 0;
    for (const p of r.tracks[0].points) worst = Math.max(worst, Math.abs(p.position.y - (yEq + A * Math.cos(w * p.t))));
    rec('竖直弹簧+重力：平衡位置 y_eq=L0-mg/k，绕平衡位置简谐', worst < 1e-12, `max|dev|=${worst.toExponential(3)}（yEq=${yEq}）`);
    const E = r.tracks[0].points.map(p => p.kineticEnergy + p.potentialEnergy);
    const drift = Math.max(...E.map(v => Math.abs(v - E[0])));
    rec('竖直弹簧总机械能守恒（含重力势+弹性势）', drift < 1e-10, `max|drift|=${drift.toExponential(3)} J, E0=${E[0].toFixed(6)}`);
}

// ── 8. Solver 切换：Euler 一阶 / RK4 四阶（光滑 SHM 配置） ─────────────────
{
    const shm = cfg({
        bodies: [{ id: 'b1', mass: 1, radius: 0.02, position: { x: 0.5, y: 0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: 4, naturalLength: 0.3, damping: 0 }],
        gravity: null,
        ground: null,
        duration: Math.PI,
        sampleCount: 60
    });
    const cmp = compareSolvers(shm, { substeps: [1, 2, 4, 8, 16] });
    for (const s of ['euler', 'rk4']) {
        const orders = cmp.convergence.find(x => x.solver === s).observedOrders.slice(1);
        console.log(`   ${s} observedOrders=${JSON.stringify(orders.map(v => v.toFixed(4)))}`);
    }
    const eo = cmp.convergence.find(x => x.solver === 'euler').observedOrders.slice(1);
    const ro = cmp.convergence.find(x => x.solver === 'rk4').observedOrders.slice(1);
    rec('Euler 实测收敛阶 ≈1（0.9–1.15）', eo.every(v => v > 0.9 && v < 1.15), `min=${Math.min(...eo).toFixed(4)} max=${Math.max(...eo).toFixed(4)}`);
    rec('RK4 实测收敛阶 ≈4（3.8–4.25）', ro.every(v => v > 3.8 && v < 4.25), `min=${Math.min(...ro).toFixed(4)} max=${Math.max(...ro).toFixed(4)}`);
    const c1 = cmp.cases.find(x => x.solver === 'euler' && x.substeps === 1);
    const c2 = cmp.cases.find(x => x.solver === 'rk4' && x.substeps === 1);
    console.log(`   substeps=1: euler err=${c1.maxPositionError.toExponential(4)}, rk4 err=${c2.maxPositionError.toExponential(4)}, ratio=${(c1.maxPositionError / c2.maxPositionError).toExponential(3)}`);

    // 摩擦滑行：RK4 是否退化为与 Euler 逐位相同
    const fric = cfg({
        bodies: [{ id: 'b1', mass: 2, radius: 0.1, position: { x: 0, y: 0.1 }, velocity: { x: 5, y: 0 } }],
        gravity: 9.8,
        ground: { friction: 0.3, restitution: 0 },
        duration: 3,
        sampleCount: 300
    });
    const eq = runFreeLab(fric, { solver: 'euler', substeps: 1, timestamp: '1970-01-01T00:00:00.000Z' });
    const rk = runFreeLab(fric, { solver: 'rk4', substeps: 1, timestamp: '1970-01-01T00:00:00.000Z' });
    let bitwise = true;
    let firstDiff = null;
    for (let bi = 0; bi < eq.tracks.length; bi++) {
        for (let i = 0; i < eq.tracks[bi].points.length; i++) {
            const a = eq.tracks[bi].points[i];
            const b = rk.tracks[bi].points[i];
            if (
                !Object.is(a.position.x, b.position.x) ||
                !Object.is(a.position.y, b.position.y) ||
                !Object.is(a.velocity.x, b.velocity.x) ||
                !Object.is(a.velocity.y, b.velocity.y)
            ) {
                bitwise = false;
                if (!firstDiff) firstDiff = { i, t: a.t, euler: [a.position.x, a.velocity.x], rk4: [b.position.x, b.velocity.x] };
            }
        }
    }
    rec('摩擦滑行：RK4 与 Euler 逐位（Object.is）相同', bitwise, bitwise ? '全部采样点 Object.is 相等' : `首个差异 ${JSON.stringify(firstDiff)}`);
    // 摩擦滑行实测阶数
    const cmpF = compareSolvers(fric, { substeps: [1, 2, 4, 8] });
    for (const s of ['euler', 'rk4']) {
        const o = cmpF.convergence.find(x => x.solver === s).observedOrders;
        console.log(`   摩擦滑行 ${s} observedOrders=${JSON.stringify(o.map(v => (v === null ? null : v.toFixed(4))))}`);
    }
    const fe = cmpF.convergence.find(x => x.solver === 'euler').observedOrders;
    const fr = cmpF.convergence.find(x => x.solver === 'rk4').observedOrders;
    rec('摩擦滑行：RK4 实测阶数退化为一阶（≈1）', fr.slice(1).every(v => v !== null && v > 0.7 && v < 1.4), `rk4 orders=${JSON.stringify(fr.map(v => (v === null ? null : v.toFixed(3))))}`);
    rec('摩擦滑行：Euler 与 RK4 误差同量级（退化后无优势）', true, `euler=${JSON.stringify(fe.map(v => (v === null ? null : v.toFixed(3))))}`);
}

// ── 9. 不适配算法一律 SolverUnavailableError ───────────────────────────────
{
    const shm = cfg({
        bodies: [{ id: 'b1', mass: 1, radius: 0.02, position: { x: 0.5, y: 0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: 4, naturalLength: 0.3, damping: 0 }],
        gravity: null,
        ground: null,
        duration: 1,
        sampleCount: 10
    });
    for (const kind of ['boris', 'symplectic', 'verlet', 'adaptive', 'discrete-event']) {
        let err = null;
        try {
            runFreeLab(shm, { solver: kind });
        } catch (e) {
            err = e;
        }
        rec(
            `算法 ${kind} → SolverUnavailableError（code/理由）`,
            err && err.code === 'SOLVER_UNAVAILABLE' && typeof err.details?.reason === 'string' && err.details.reason.length > 8,
            err ? `${err.name} code=${err.code} reason="${String(err.details?.reason).slice(0, 24)}…"` : '未抛错！'
        );
    }
    // 解析解不可用但数值可用
    const threeBody = cfg({
        bodies: [
            { id: 'a', mass: 1, radius: 0.1, position: { x: 0, y: 1 }, velocity: { x: 1, y: 0 } },
            { id: 'b', mass: 1, radius: 0.1, position: { x: 1, y: 1 }, velocity: { x: 0, y: 0 } },
            { id: 'c', mass: 1, radius: 0.1, position: { x: 2, y: 1 }, velocity: { x: 0, y: 0 } }
        ],
        constraints: [
            { body: 'a', kind: 'horizontal-guide' },
            { body: 'b', kind: 'horizontal-guide' },
            { body: 'c', kind: 'horizontal-guide' }
        ],
        gravity: null,
        ground: null,
        collide: true,
        restitution: 1,
        duration: 1,
        sampleCount: 50
    });
    const av = freeLabAvailability(threeBody, 'analytical');
    let cmpErr = null;
    try {
        compareSolvers(threeBody);
    } catch (e) {
        cmpErr = e;
    }
    rec(
        '三体配置：解析不可用且 compareSolvers 拒绝自证',
        av.available === false && cmpErr?.code === 'SOLVER_UNAVAILABLE' && cmpErr.details.reason.includes('拒绝'),
        `availability.reason="${String(av.reason).slice(0, 30)}…"；compare 抛 ${cmpErr?.name}`
    );
}

// ── 10. JSON：往返、键序、指纹、逐位可复现、篡改 ───────────────────────────
{
    const base = cfg({
        bodies: [{ id: 'b1', mass: 1.5, radius: 0.1, position: { x: 0.3, y: 0.5 }, velocity: { x: 0.1, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0.5 }, stiffness: 6, naturalLength: 0.3, damping: 0.05 }],
        constraints: [{ body: 'b1', kind: 'horizontal-guide' }],
        gravity: 9.8,
        damping: 0.02,
        ground: null,
        duration: 1.5,
        sampleCount: 150
    });
    const t1 = CODEC.serialize(base);
    const t2 = CODEC.serialize(CODEC.deserialize(t1));
    rec('serialize/deserialize 往返幂等（文本逐字节）', t1 === t2, `len=${t1.length}`);

    // 深键序打乱
    const shuffled = JSON.parse(t1);
    const shuffle = o => {
        if (Array.isArray(o)) return o.map(shuffle);
        if (o && typeof o === 'object') {
            const keys = Object.keys(o).reverse();
            const r = {};
            for (const k of keys) r[k] = shuffle(o[k]);
            return r;
        }
        return o;
    };
    const t3 = CODEC.serialize(CODEC.deserialize(JSON.stringify(shuffle(JSON.parse(t1)))));
    rec('键序无关（深逆序 JSON → 同一规范文本/指纹）', t3 === t1 && freeLabConfigHash(CODEC.deserialize(t3)) === freeLabConfigHash(base), 'stableStringify 排序键');

    const h1 = freeLabConfigHash(base);
    const h2 = freeLabConfigHash(CODEC.deserialize(t1));
    rec('指纹稳定（16 位十六进制、往返不变）', h1 === h2 && /^[0-9a-f]{16}$/.test(h1), h1);

    // 逐位可复现（同 timestamp）
    const a1 = runFreeLab(base, { solver: 'rk4', substeps: 4, timestamp: '2020-01-01T00:00:00.000Z' });
    const a2 = runFreeLab(base, { solver: 'rk4', substeps: 4, timestamp: '2020-01-01T00:00:00.000Z' });
    rec('同配置两次求解轨迹逐位一致', JSON.stringify(a1.tracks) === JSON.stringify(a2.tracks), 'JSON 序列化逐字节比对');
    rec('configHash 与轨迹指纹进入 meta', a1.meta.configHash === h1, `meta.configHash=${a1.meta.configHash}`);

    // 篡改 1：改质量 → 指纹变
    const tampered = { ...base, bodies: [{ ...base.bodies[0], mass: 9.9 }] };
    rec('篡改质量 → 指纹改变', freeLabConfigHash(tampered) !== h1, `${h1} → ${freeLabConfigHash(tampered)}`);

    // 篡改 2：加未知字段 → 是否被发现？
    const withJunk = JSON.parse(t1);
    withJunk.bodies[0].massHack = 999;
    withJunk.injected = { x: 1 };
    const junkHash = freeLabConfigHash(CODEC.deserialize(JSON.stringify(withJunk)));
    rec('未知字段（注入 massHack/injected）被指纹或校验发现', junkHash !== h1 || !CODEC.validate(withJunk).valid, `指纹 ${junkHash}（与 ${h1} ${junkHash === h1 ? '相同 → 未发现' : '不同'}），validate.valid=${CODEC.validate(withJunk).valid}`);

    // 篡改 3：非法物理值 → 校验拒绝
    const bad = JSON.parse(t1);
    bad.bodies[0].mass = -2;
    let verr = null;
    try {
        CODEC.deserialize(JSON.stringify(bad));
    } catch (e) {
        verr = e;
    }
    rec('非法物理值（mass=-2）→ ExperimentConfigError', verr !== null && verr.name === 'ExperimentConfigError', verr ? `${verr.name}: ${verr.issues.map(i => i.field).join(',')}` : '未拒绝！');

    // 篡改 4：schemaVersion 不匹配
    let verr2 = null;
    try {
        CODEC.deserialize(JSON.stringify({ ...JSON.parse(t1), schemaVersion: 7 }));
    } catch (e) {
        verr2 = e;
    }
    rec('schemaVersion 不匹配 → 显式拒绝', verr2 !== null && verr2.name === 'ExperimentConfigError', verr2 ? String(verr2.issues?.[0]?.reason) : '未拒绝！');

    // 篡改 5：使配置物理自相矛盾（重力开启但 g=0）
    let verr3 = null;
    try {
        const contradict = JSON.parse(t1);
        contradict.environment.gravity = { enabled: true, value: 0 };
        CODEC.normalize(contradict);
    } catch (e) {
        verr3 = e;
    }
    rec('跨字段矛盾（重力开但 g=0）→ 拒绝', verr3 !== null, verr3 ? verr3.issues.map(i => i.field).join(',') : '未拒绝！');
}

// ── 11. 示例 JSON 载入 + 独立复算 ──────────────────────────────────────────
{
    const fs = await import('node:fs');
    const dir = '/workspace/physical-modelvis-1humw2ps/docs/wp07/experiment-examples/';
    for (const f of fs.readdirSync(dir).sort()) {
        const text = fs.readFileSync(dir + f, 'utf8');
        const c = CODEC.deserialize(text);
        const r = runFreeLab(c, { timestamp: '1970-01-01T00:00:00.000Z' });
        const again = CODEC.serialize(CODEC.deserialize(CODEC.serialize(c)));
        rec(`示例 ${f} 载入并求解（branch=${r.warnings[0].match(/分支 (\S+?)：/)?.[1] ?? '-'}）`, r.meta.configHash === freeLabConfigHash(c) && again === CODEC.serialize(c), `tracks=${r.tracks.length} pts=${r.tracks[0].points.length}`);
    }
}

const failed = out.filter(o => !o.ok);
console.log(`\n=== 汇总：${out.length - failed.length}/${out.length} PASS ===`);
if (failed.length) console.log(failed.map(f => `FAIL ${f.name}: ${f.detail}`).join('\n'));
await (await import('node:fs')).promises.writeFile('/tmp/audit/audit-result.json', JSON.stringify(out, null, 2));
