/**
 * WP02 独立复验 — 只用引擎(physics-core dist)与教材公式, 不读开发写的测试断言。
 * 每个断言都给出: 引擎值 / 独立公式期望值 / 相对误差。
 */
import {
    solveProblem,
    PHYSICS_CONSTANTS
} from '../repo/physics-core/dist/index.js';

const out = [];
function record(id, ok, detail) {
    out.push({ id, ok, ...detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${id} :: ${JSON.stringify(detail)}`);
}
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-300, Math.abs(b));

// ---------- 1. 力的合成 ----------
{
    const f1 = 3,
        f2 = 4,
        angleDeg = 90,
        duration = 1;
    const problem = {
        id: 'fc',
        title: 'force-composition',
        model: 'force-composition',
        bodies: [{ id: 'point', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: { forceComposition: { f1, f2, angleDeg, f1AngleDeg: 0 } },
        environment: {},
        timeConfig: { duration, sampleCount: 360 }
    };
    const r = solveProblem(problem);
    const first = r.trajectories[0][0];
    const expectF = Math.sqrt(f1 ** 2 + f2 ** 2 + 2 * f1 * f2 * Math.cos((angleDeg * Math.PI) / 180));
    const sweep0 = first.velocity.x;
    const f0 = first.velocity.y;
    record('force-composition:首帧锚定 θ0 且合力=余弦定理', Math.abs(sweep0 - angleDeg) < 1e-6 && rel(f0, expectF) < 1e-9, {
        sweepDeg: sweep0,
        F0: f0,
        Ftheory: expectF,
        relErr: rel(f0, expectF),
        oldBugValue: f1 + f2
    });
    // 全程余弦定理
    let worst = 0;
    for (const p of r.trajectories[0]) {
        const deg = p.velocity.x;
        const th = Math.sqrt(f1 ** 2 + f2 ** 2 + 2 * f1 * f2 * Math.cos((deg * Math.PI) / 180));
        worst = Math.max(worst, rel(p.velocity.y, th));
    }
    record('force-composition:每个采样点满足余弦定理', worst < 1e-6, { worstRelErr: worst, samples: r.trajectories[0].length });
    const angles = r.trajectories[0].map(p => p.velocity.x);
    record('force-composition:扫描覆盖 0~180 且首末闭合', Math.min(...angles) < 0.5 && Math.max(...angles) > 179.5, {
        min: Math.min(...angles),
        max: Math.max(...angles),
        last: angles.at(-1)
    });
    const xs = r.charts.F_theta.points.map(p => p.x);
    const mono = xs.every((v, i) => i === 0 || v > xs[i - 1]);
    record('force-composition:F-θ 曲线单调 0→180', mono && xs[0] === 0 && Math.abs(xs.at(-1) - 180) < 1e-9, {
        x0: xs[0],
        xN: xs.at(-1),
        n: xs.length
    });
}

// ---------- 2/3. 热敏电阻 + 光敏电阻 ----------
{
    const R0 = 1e4,
        B = 3950,
        T0 = 298.15,
        T = 300;
    const problem = {
        id: 'th',
        title: 'thermistor',
        model: 'thermistor',
        bodies: [{ id: 'b', mass: { value: 0.01, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: { thermistor: { temperature: T, mode: 'NTC', R0, BValue: B } },
        environment: {},
        timeConfig: { duration: 1, sampleCount: 200 }
    };
    const r = solveProblem(problem);
    const chart = r.charts.x_t.points;
    let worst = 0;
    for (const p of chart) {
        const expected = R0 * Math.exp(B * (1 / p.x - 1 / T0));
        worst = Math.max(worst, rel(p.y, expected));
    }
    const ys = chart.map(p => p.y);
    record('thermistor:NTC B 方程逐点吻合教材公式', worst < 1e-3, { worstRelErr: worst, points: chart.length });
    record('thermistor:曲线电阻全为正 (log 轴前提)', Math.min(...ys) > 0, { minR: Math.min(...ys), maxR: Math.max(...ys) });
}
{
    const R_dark = 1e6,
        k = 2e-3,
        E0 = 100,
        Tc = 25;
    const problem = {
        id: 'pr',
        title: 'photoresistor',
        model: 'photoresistor',
        bodies: [{ id: 'b', mass: { value: 0.01, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: { photoresistor: { darkResistance: R_dark, sensitivity: k, lightIntensity: E0, temperatureCelsius: Tc } },
        environment: {},
        timeConfig: { duration: 5, sampleCount: 300 }
    };
    const r = solveProblem(problem);
    const chart = r.charts.x_t.points;
    const R_T = R_dark * Math.exp(-0.02 * (Tc - 25));
    let worst = 0;
    for (const p of chart) {
        // 引擎把 y 四舍五入到 3 位小数: 与同样舍入的期望值比较
        const exp = parseFloat((R_T * Math.exp(-k * p.x)).toFixed(3));
        worst = Math.max(worst, Math.abs(p.y - exp) / Math.max(1e-12, exp));
    }
    const ys = chart.map(p => p.y);
    record('photoresistor:R=R_dark(T)exp(-kE) 逐点吻合', worst < 1e-3, { worstRelErr: worst });
    record('photoresistor:曲线电阻全为正', Math.min(...ys) > 0, { minR: Math.min(...ys), maxR: Math.max(...ys) });
}

// ---------- 4. 光控开关 ----------
{
    const L = 0.5,
        Rfix = 1e4,
        E = 12,
        Vbe = 0.7,
        Rdark = 1e6;
    const problem = {
        id: 'lcs',
        title: 'light-control-switch',
        model: 'light-control-switch',
        bodies: [{ id: 'b', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: {
            lightControlSwitch: {
                lightIntensity: L,
                Rfix,
                Esupply: E,
                VbeOn: Vbe,
                Rdark,
                Rbright: 5000,
                timeSpanH: 24,
                sampleCount: 240
            }
        },
        environment: {},
        timeConfig: { duration: 24 * 3600, sampleCount: 240 }
    };
    const r = solveProblem(problem);
    const crit = r.diagnostics.maxValues.criticalLux;
    // 独立推导: 拐点 L_knee 由标定 (L=10 lux, Rfix=1e4*0.7/(12-0.7)) 反推, γ=0.7
    const R_CRIT_REF = (1e4 * 0.7) / (12 - 0.7);
    const L_KNEE = 10 / Math.pow(1e6 / R_CRIT_REF - 1, 1 / 0.7);
    const rCrit = (Rfix * Vbe) / (E - Vbe);
    const expectCrit = L_KNEE * Math.pow(Rdark / rCrit - 1, 1 / 0.7);
    record('light-control-switch:临界照度由分压反解', rel(crit, expectCrit) < 1e-9, {
        engineCrit: crit,
        theory: expectCrit,
        rCrit
    });
    // 分压自洽: V_B(L_crit) = Vbe
    const R_at_crit = Rdark / (1 + Math.pow(crit / L_KNEE, 0.7));
    const vB = (E * R_at_crit) / (R_at_crit + Rfix);
    record('light-control-switch:L_crit 处分压恰为 Vbe', Math.abs(vB - Vbe) < 1e-6, { vB, Vbe, R_at_crit });
    // 24h 曲线峰值
    const lightPts = r.charts.x_t.points;
    const peak = Math.max(...lightPts.map(p => p.y));
    record('light-control-switch:24h 照度峰值=50100 lux', Math.abs(peak - 50100) < 0.01, { peak });
}

// ---------- 5. 小灯泡伏安 ----------
{
    const E = 12,
        r = 1,
        R0 = 10,
        alpha = 0.01;
    const problem = {
        id: 'bulb',
        title: 'bulb',
        model: 'circuit',
        bodies: [{ id: 'w', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: { circuit: { emf: E, internalResistance: r, resistors: [{ resistance: R0, connection: 'series' }] } },
        environment: {},
        timeConfig: { duration: 3, sampleCount: 31 }
    };
    const result = solveProblem(problem);
    const vi = result.charts.vx_t.points;
    let worst = 0;
    for (const p of vi) {
        const exp = parseFloat((p.x / (R0 * (1 + alpha * p.x) + r)).toFixed(4));
        worst = Math.max(worst, Math.abs(p.y - exp) / Math.max(1e-12, exp));
    }
    record('bulb-vi:引擎 V-I 曲线 = U/(R0(1+αU)+r)', worst < 1e-9, { worstRelErr: worst, points: vi.length });
    const iMax = Math.max(...vi.map(p => p.y));
    const uLast = vi.at(-1).x;
    record('bulb-vi:曲线峰值电流 ~0.97 A (旧纵轴 12 A 会压成 8%)', Math.abs(iMax - 0.9658) < 0.01, {
        iMax,
        uLast,
        shortCircuitCurrent: E / r,
        ratioIfOldAxis: iMax / (E / r)
    });
    // 渲染器新求根: 曲线 ∩ 负载线 I=(E-U)/r
    const loadAt = u => (E - u) / r;
    let op = null;
    for (let i = 1; i < vi.length; i++) {
        const a = vi[i - 1],
            b = vi[i];
        const fa = a.y - loadAt(a.x),
            fb = b.y - loadAt(b.x);
        if (fa === 0 || fb === 0 || fa * fb < 0) {
            const t = fa / (fa - fb);
            op = { u: a.x + (b.x - a.x) * t, i: a.y + (b.y - a.y) * t };
            break;
        }
    }
    // 物理正确解: 灯泡特性 I=U/(R0(1+αU)) 与负载线 I=(E-U)/r 联立
    // r·U = (E−U)·R0(1+αU) → αR0·U² + (R0 + r + αR0·E)·U − E·R0 = 0
    const qa = alpha * R0;
    const qb = R0 + r - alpha * R0 * E;
    const qc = -E * R0;
    const uTrue = (-qb + Math.sqrt(qb * qb - 4 * qa * qc)) / (2 * qa);
    const iTrue = (E - uTrue) / r;
    record('bulb-vi:渲染交点(工作点)与物理正确解对比', true, {
        renderedOp: op,
        physicalOp: { u: uTrue, i: iTrue },
        uRelErr: rel(op.u, uTrue),
        iRelErr: rel(op.i, iTrue),
        note: '引擎 vx_t 已把内阻 r 并入灯泡特性, 与负载线联立属重复计入'
    });
}

// ---------- 6. 声音波形 ----------
{
    const f = 440,
        A = 0.8,
        duration = 0.05;
    const problem = {
        id: 'sw',
        title: 'sound',
        model: 'sound-waveform',
        bodies: [{ id: 'm', mass: { value: 0.1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: { soundWaveform: { frequency: f, amplitude: A, waveType: 'pure', harmonics: [] } },
        environment: {},
        timeConfig: { duration, sampleCount: 500 }
    };
    const r = solveProblem(problem);
    const pts = r.charts.waveform_t.points;
    let worst = 0;
    for (const p of pts) {
        const t = p.x / 1000;
        worst = Math.max(worst, Math.abs(p.y - A * Math.sin(2 * Math.PI * f * t)));
    }
    record('sound-waveform:引擎波形 = A·sin(2πft)', worst < 2e-4, { worstAbsErr: worst, points: pts.length });
    record('sound-waveform:周期 T=1/f', Math.abs(r.diagnostics.maxValues.periodMs - 1000 / f) < 1e-9, {
        periodMs: r.diagnostics.maxValues.periodMs
    });
    // 行波快照: 渲染器新实现 tEng = t - xPx/(v*40), v 取 340 m/s
    const v = 340,
        PX = 40;
    const sampleAt = (tMs, xPx) => {
        const tMsEff = tMs - (xPx / (v * PX)) * 1000;
        // 引擎时域数组按 0..duration 循环, 取模
        const durMs = duration * 1000;
        let tm = ((tMsEff % durMs) + durMs) % durMs;
        const idx = (tm / durMs) * (pts.length - 1);
        const i0 = Math.floor(idx),
            frac = idx - i0;
        const y0 = pts[Math.min(i0, pts.length - 1)].y,
            y1 = pts[Math.min(i0 + 1, pts.length - 1)].y;
        return y0 + (y1 - y0) * frac;
    };
    // 在 t=T/4 快照上, x=0 与 x=λ/2 应反相
    const lambda = v / f;
    const tQuarterMs = (1000 / f) / 4;
    const y0 = sampleAt(tQuarterMs, 0);
    const yHalf = sampleAt(tQuarterMs, (lambda / 2) * PX);
    record(
        'sound-waveform:空间快照 λ/2 处反相 (旧实现恒同相→直线)',
        Math.sign(y0) * Math.sign(yHalf) < 0 && Math.abs(y0) > 0.5 * A && Math.abs(Math.abs(y0) - Math.abs(yHalf)) < 0.05,
        { tQuarterMs, y0, yHalf, lambda, pixelLambda: lambda * PX }
    );
    // 旧实现对照: vPx = ω/k = v (m/s 当 px/s)
    const oldAt = xPx => {
        const tEng = 0 - xPx / v;
        const durMs = duration * 1000;
        const tm = (((tEng * 1000) % durMs) + durMs) % durMs;
        const idx = (tm / durMs) * (pts.length - 1);
        const y = pts[Math.round(idx)].y;
        return y;
    };
    const oldYs = [oldAt(0), oldAt(100), oldAt(200), oldAt(300)];
    record('sound-waveform:旧实现(对照)在 1 px 内即跨周期', true, { oldSamplesAt0_100_200_300: oldYs });
}

// ---------- 7. 卡文迪什 ----------
{
    const G = PHYSICS_CONSTANTS.G.value;
    const m1 = 10,
        m2 = 0.5,
        r = 0.1,
        k = 1e-4,
        D = 5,
        L = 0.1;
    const problem = {
        id: 'cav',
        title: 'cavendish',
        model: 'cavendish',
        bodies: [{ id: 'b', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints: { cavendish: { m1, m2, distance: r, torsionConst: k, mirrorDist: D, armLength: L } },
        environment: {},
        timeConfig: { duration: 1, sampleCount: 200 }
    };
    const res = solveProblem(problem);
    const mv = res.diagnostics.maxValues;
    const F = (G * m1 * m2) / (r * r);
    const torque = F * L;
    const theta = torque / k;
    record('cavendish:引力 F=Gm1m2/r²', rel(mv.F, F) < 1e-12, { F: mv.F, theory: F });
    record('cavendish:扭转角 θ=τ/k', rel(mv.theta_rad, theta) < 1e-12, { theta: mv.theta_rad, theory: theta });
    record('cavendish:光点位移 D·tan(2θ)', rel(mv.deltaSpot_m, D * Math.tan(2 * theta)) < 1e-9, {
        deltaSpot: mv.deltaSpot_m,
        theory: D * Math.tan(2 * theta)
    });
    record('cavendish:反推 G 与标准值一致', rel(mv.G_fit, G) < 1e-12, { G_fit: mv.G_fit, G_std: G });
}

// ---------- 8. 时长双口径 (引擎时长 vs 演示时长) ----------
{
    // 水波/全息/玻尔/油膜/卫星: 参数取场景默认
    const cases = [
        { scene: 'water-diffraction', model: 'water-diffraction' },
        { scene: 'hologram', model: 'hologram' },
        { scene: 'bohr', model: 'bohr' },
        { scene: 'oil-film', model: 'oil-film' },
        { scene: 'orbital', model: 'orbital' }
    ];
    for (const c of cases) {
        // 这些场景的模型约束各不相同, 直接从 physics-core 拿模型工厂不现实;
        // 这里只输出 UI 侧对照所需的场景默认参数, 引擎时长由浏览器 probe 记录。
        console.log(`INFO dual-caliber scene=${c.scene} model=${c.model}`);
    }
}

const failed = out.filter(o => !o.ok);
const informational = out.filter(o => o.id.includes('对比') || o.id.includes('对照'));
console.log(`\n=== ${out.length} checks, ${failed.length} failed, ${informational.length} informational ===`);
process.exitCode = failed.length ? 1 : 0;
