/**
 * 独立物理复算（复审用）: 只读引擎 outputs, 期望值全部由解析式在脚本内独立计算。
 * 运行: node checks/wp02-independent.mjs <repo-dist-index.js>
 */
import { pathToFileURL } from 'node:url';

const distPath = process.argv[2] ?? '/tmp/stage1-review2/repo/physics-core/dist/index.js';
const core = await import(pathToFileURL(distPath).href);

const out = [];
const rec = (name, ok, detail) => {
    out.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} :: ${JSON.stringify(detail)}`);
};

function problem(model, constraints, duration = 1, sampleCount = 50) {
    return {
        id: 'independent',
        model,
        bodies: [{ id: 'b', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
        constraints,
        timeConfig: { duration, sampleCount },
        environment: {}
    };
}

/* ---------------------------------------------------------------- 1. 小灯泡工作点 */
{
    const E = 12,
        r = 1,
        R0 = 10,
        alpha = 0.01;
    // 独立二分: I_bulb(U)=U/(R0(1+αU)) 与负载线 (E−U)/r
    const bulb = u => u / (R0 * (1 + alpha * u));
    let lo = 0,
        hi = E;
    for (let k = 0; k < 300; k++) {
        const mid = (lo + hi) / 2;
        if (bulb(mid) - (E - mid) / r < 0) lo = mid;
        else hi = mid;
    }
    const uExp = (lo + hi) / 2;
    const iExp = bulb(uExp);

    const model = new core.CircuitModel();
    const res = model.solve(
        problem('circuit', {
            circuit: { emf: E, internalResistance: r, resistors: [{ resistance: R0, connection: 'series' }] }
        })
    );
    const mv = res.diagnostics.maxValues;
    const u = mv.bulbWorkingU,
        i = mv.bulbWorkingI;
    rec('灯泡工作点 U', Math.abs(u - uExp) < 0.005, { engine: u, analytic: +uExp.toFixed(4) });
    rec('灯泡工作点 I', Math.abs(i - iExp) < 0.005, { engine: i, analytic: +iExp.toFixed(4) });
    rec('灯泡工作点非旧错解 (11.08/0.915)', Math.abs(u - 11.08) > 0.02 && Math.abs(i - 0.915) > 0.01, {
        engine: [u, i]
    });
    // 特性曲线不含内阻: 曲线末端点应 = E/(R0(1+αE))
    const curve = res.charts.vx_t.points;
    const last = curve[curve.length - 1];
    rec('灯泡特性曲线不含内阻', Math.abs(last.y - E / (R0 * (1 + alpha * E))) < 5e-3, {
        curveEnd: [last.x, last.y],
        analytic: +(E / (R0 * (1 + alpha * E))).toFixed(4),
        wrongOld: +(E / (R0 * (1 + alpha * E) + r)).toFixed(4)
    });
    // 工作点必须同时满足两条曲线
    rec('工作点满足两式', Math.abs(bulb(u) - i) < 1e-3 && Math.abs((E - u) / r - i) < 5e-3, {
        onBulb: +(bulb(u) - i).toExponential(2),
        onLoad: +((E - u) / r - i).toExponential(2)
    });
}

/* ---------------------------------------------------------------- 2. 力的合成 */
{
    const model = new core.ForceCompositionModel();
    const F1 = 3,
        F2 = 4;
    for (const [deg, expected] of [
        [0, 7],
        [90, 5],
        [180, 1]
    ]) {
        const res = model.solve(
            problem('force-composition', { forceComposition: { f1: F1, f2: F2, angleDeg: deg } }, 1, 360)
        );
        const p0 = res.trajectories[0][0];
        rec(`力的合成 θ=${deg}° 首帧合力`, Math.abs(p0.velocity.y - expected) < 1e-6, {
            engine: +p0.velocity.y.toFixed(6),
            analytic: expected,
            sweepAngle: +p0.velocity.x.toFixed(3)
        });
    }
    // 余弦定理: 任意角度
    for (const deg of [30, 60, 120, 150]) {
        const res = model.solve(
            problem('force-composition', { forceComposition: { f1: F1, f2: F2, angleDeg: deg } }, 1, 360)
        );
        const p0 = res.trajectories[0][0];
        const expected = Math.hypot(F1 + F2 * Math.cos((deg * Math.PI) / 180), F2 * Math.sin((deg * Math.PI) / 180));
        rec(`力的合成 θ=${deg}° 余弦定理`, Math.abs(p0.velocity.y - expected) < 1e-6, {
            engine: +p0.velocity.y.toFixed(6),
            analytic: +expected.toFixed(6)
        });
    }
    // 扫掠角首帧 = 设定角
    const res = model.solve(
        problem('force-composition', { forceComposition: { f1: F1, f2: F2, angleDeg: 90 } }, 1, 360)
    );
    rec('力的合成首帧扫掠角=设定角 (不出现 0° 冒充 90°)', Math.abs(res.trajectories[0][0].velocity.x - 90) < 1e-6, {
        sweep: res.trajectories[0][0].velocity.x
    });
}

/* ---------------------------------------------------------------- 3. 光敏电阻 */
{
    const Rdark = 1e6,
        k = 0.002,
        E0 = 100;
    const model = new core.PhotoresistorModel();
    const res = model.solve(
        problem('photoresistor', { photoresistor: { darkResistance: Rdark, sensitivity: k, lightIntensity: E0 } }, 5, 50)
    );
    const track = res.trajectories[0];
    const tEnd = track[track.length - 1].t;
    rec('光敏轨迹时间范围 0..duration (不是照度)', Math.abs(tEnd - 5) < 1e-9 && track[0].t === 0, { t0: track[0].t, tEnd });
    let maxErr = 0;
    for (const p of track) {
        const expected = Rdark * Math.exp(-k * p.position.x);
        maxErr = Math.max(maxErr, Math.abs((p.position.y ?? p.velocity.x) - expected) / expected);
    }
    rec('光敏 R=R_dark·exp(−kE)', maxErr < 1e-9, { maxRelErr: maxErr });
}

/* ---------------------------------------------------------------- 4. 热敏电阻 */
{
    const R0 = 10000,
        B = 3950,
        T0 = 298.15,
        T = 320;
    const model = new core.ThermistorModel();
    const res = model.solve(problem('thermistor', { thermistor: { temperature: T, mode: 'NTC', R0, BValue: B } }));
    const mv = res.diagnostics.maxValues;
    const expected = R0 * Math.exp(B * (1 / T - 1 / T0));
    const got = mv.resistance ?? mv.R ?? mv.thermistorResistance;
    rec('热敏 R=R0·exp(B(1/T−1/T0))', got != null && Math.abs(got - expected) / expected < 1e-9, {
        engine: got,
        analytic: +expected.toFixed(4),
        keys: Object.keys(mv).slice(0, 8)
    });
}

/* ---------------------------------------------------------------- 5. 卡文迪什 */
{
    const G = 6.6743e-11,
        m1 = 1.5,
        m2 = 0.73,
        r = 0.046,
        L = 0.5,
        kTorsion = 1e-4,
        D = 2.5;
    const model = new core.CavendishModel();
    const res = model.solve(
        problem('cavendish', {
            cavendish: { m1, m2, distance: r, armLength: L, torsionConst: kTorsion, mirrorDist: D }
        })
    );
    const mv = res.diagnostics.maxValues;
    const F = (G * m1 * m2) / (r * r);
    const tau = F * L;
    const theta = tau / kTorsion;
    const spot = D * Math.tan(2 * theta);
    console.log('   cavendish keys:', Object.keys(mv).join(','));
    const pairs = [
        ['F', F],
        ['torque', tau],
        ['theta_rad', theta],
        ['deltaSpot_m', spot]
    ];
    for (const [name, expected] of pairs) {
        const key = name;
        const got = mv[key];
        rec(`卡文迪什 ${name}`, got != null && Math.abs(got - expected) / Math.abs(expected) < 1e-6, {
            key,
            engine: got,
            analytic: expected
        });
    }
}

/* ---------------------------------------------------------------- 6. 声音波形 */
{
    const f = 5000,
        A = 0.6,
        duration = 0.5;
    const model = new core.SoundWaveformModel();
    const res = model.solve(
        problem('sound-waveform', { soundWaveform: { frequency: f, amplitude: A, waveType: 'pure' } }, duration, 500)
    );
    const meta = res.meta ?? {};
    console.log('   sound meta sample:', JSON.stringify(meta).slice(0, 240));
    const chart = res.charts.waveform_t;
    const pts = chart.points;
    const dt = (pts[1].x - pts[0].x) / 1000;
    const rate = 1 / dt;
    rec('声波采样率 ≥ 2f (Nyquist)', rate >= 2 * f, { sampleRateHz: +rate.toFixed(1), f });
    let maxErr = 0;
    for (const p of pts.slice(0, 200)) {
        const expected = A * Math.sin(2 * Math.PI * f * (p.x / 1000));
        maxErr = Math.max(maxErr, Math.abs(p.y - expected));
    }
    rec('纯音逐点 = A·sin(2πft)', maxErr < 2e-2, { maxAbsErr: +maxErr.toFixed(5), firstPoints: pts.slice(0, 3) });
}

console.log('\n' + JSON.stringify({ total: out.length, pass: out.filter(o => o.ok).length }, null, 1));
if (out.some(o => !o.ok)) process.exitCode = 1;
