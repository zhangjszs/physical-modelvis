/**
 * 八大物理领域「理论预期」测试 (WP02 物理正确性与数据真源统一)
 *
 * 约定:
 *   1. 每条期望值都在测试内用**独立的教材公式表达式**重新算一遍, 不复制模型实现,
 *      也不硬编码模型输出;
 *   2. 物理常量一律从 `units/constants.ts` 的 PHYSICS_CONSTANTS 取 (单一真源);
 *   3. 对比用 `toBeCloseTo`, 或显式写相对误差上限, 并在注释中说明误差来源与量级。
 *
 * 覆盖领域与模型:
 *   1 牛顿力学/运动学   projectile
 *   2 能量与动量守恒      collision-elastic / spring-oscillator
 *   3 电场磁场洛伦兹力    uniform-magnetic-field / em-combined-field (速度选择器)
 *   4 电路与电磁感应      circuit / capacitor-charge / em-induction
 *   5 波动干涉衍射        single-slit / interference / mechanical-wave
 *   6 几何光学            refraction
 *   7 热力学              gas-law
 *   8 原子物理            bohr-model / photoelectric
 */

import { describe, it, expect } from 'vitest';
import { ProjectileModel } from '../../src/models/projectile.js';
import { CollisionModel } from '../../src/models/collision.js';
import { SpringOscillatorModel } from '../../src/models/spring-oscillator.js';
import { UniformMagneticModel } from '../../src/models/uniform-magnetic-field.js';
import { EMCombinedFieldModel } from '../../src/models/em-combined-field.js';
import { CircuitModel } from '../../src/models/circuit.js';
import { CapacitorChargeModel } from '../../src/models/capacitor-charge.js';
import { EMInductionModel } from '../../src/models/em-induction.js';
import { SingleSlitModel } from '../../src/models/single-slit.js';
import { InterferenceModel } from '../../src/models/interference.js';
import { MechanicalWaveModel } from '../../src/models/mechanical-wave.js';
import { RefractionModel } from '../../src/models/refraction.js';
import { GasLawModel } from '../../src/models/gas-law.js';
import { BohrModel } from '../../src/models/bohr.js';
import { PhotoelectricModel } from '../../src/models/photoelectric.js';
import { PHYSICS_CONSTANTS } from '../../src/units/constants.js';
import type { PhysicsProblem } from '../../src/types/problem.js';

const G = PHYSICS_CONSTANTS.g.value; // 教材口径 9.8 m/s²
const E_CHARGE = PHYSICS_CONSTANTS.e.value; // 基本电荷
const ELECTRON_MASS = PHYSICS_CONSTANTS.electronMass.value;
const H_PLANCK = PHYSICS_CONSTANTS.h.value;
const C_LIGHT = PHYSICS_CONSTANTS.c.value;
const R_GAS = PHYSICS_CONSTANTS.R.value;
const EPSILON0 = PHYSICS_CONSTANTS.epsilon0.value;
const DEG = Math.PI / 180;

// ============================================================================
// 领域 1 · 牛顿力学与运动学
// ============================================================================
describe('领域 1 · 牛顿力学与运动学', () => {
    const model = new ProjectileModel();

    function makeProblem(
        v0x: number,
        v0y: number,
        h0: number,
        g: number,
        duration: number,
        sampleCount = 400
    ): PhysicsProblem {
        return {
            id: 'theory-projectile',
            model: 'projectile',
            bodies: [
                { id: 'ball', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: h0 }, velocity: { x: v0x, y: v0y } }
            ],
            environment: { gravity: { enabled: true, value: g }, ground: { enabled: true, y: 0 } },
            timeConfig: { duration, sampleCount }
        };
    }

    it('斜抛: 射程 R = v₀²·sin(2θ)/g, 最高点 H = v₀²·sin²θ/(2g)', () => {
        // 教材结论: 抛体运动水平方向匀速、竖直方向匀变速, 消去 t 得
        //   R = v₀²·sin(2θ)/g (落回同一高度), H = v₀²·sin²θ/(2g)
        const v0 = 20;
        const thetaDeg = 30;
        const theta = thetaDeg * DEG;
        const expectedRange = (v0 * v0 * Math.sin(2 * theta)) / G;
        const expectedApex = (v0 * v0 * Math.sin(theta) ** 2) / (2 * G);

        const r = model.solve(makeProblem(v0 * Math.cos(theta), v0 * Math.sin(theta), 0, G, 4));
        // 纯解析解, 误差只来自浮点, 取 1e-12 的绝对比较
        expect(r.diagnostics.maxValues.range).toBeCloseTo(expectedRange, 12);
        expect(r.diagnostics.maxValues.apexHeight).toBeCloseTo(expectedApex, 12);
        // 两个方向独立: 水平位移 = v₀x·t飞行
        expect(r.diagnostics.maxValues.range).toBeCloseTo(
            v0 * Math.cos(theta) * r.diagnostics.maxValues.flightTime,
            12
        );
    });

    it('自由落体: 落地时间 t = √(2h/g)', () => {
        // 教材结论: 初速度为零的自由落体 h = ½gt² ⇒ t = √(2h/g)
        const h0 = 20;
        const expectedTime = Math.sqrt((2 * h0) / G);
        const r = model.solve(makeProblem(0, 0, h0, G, 3, 300));

        expect(r.diagnostics.maxValues.flightTime).toBeCloseTo(expectedTime, 12);
        // 落地瞬间位移满足 h = ½gt², 即末点 y≈0, 水平位移恒为 0
        const last = r.trajectories[0]![r.trajectories[0]!.length - 1]!;
        expect(Math.abs(last.position.y)).toBeLessThan(1e-9);
        expect(last.position.x).toBeCloseTo(0, 12);
    });
});

// ============================================================================
// 领域 2 · 能量与动量守恒
// ============================================================================
describe('领域 2 · 能量与动量守恒', () => {
    const collision = new CollisionModel();
    const spring = new SpringOscillatorModel();

    it('完全弹性碰撞: 动量守恒 + 动能守恒 (一维两体解析解)', () => {
        // 教材结论:
        //   动量守恒 m₁v₁ + m₂v₂ = m₁v₁' + m₂v₂'
        //   弹性碰撞动能守恒 ⇒ v₁' = ((m₁−m₂)v₁ + 2m₂v₂)/(m₁+m₂)
        const m1 = 2;
        const m2 = 5;
        const v1 = 6;
        const v2 = -2;
        const expectedV1 = ((m1 - m2) * v1 + 2 * m2 * v2) / (m1 + m2);
        const expectedV2 = ((m2 - m1) * v2 + 2 * m1 * v1) / (m1 + m2);

        const r = collision.solve({
            id: 'theory-collision',
            model: 'collision-elastic',
            bodies: [
                { id: 'b1', mass: { value: m1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: v1, y: 0 } },
                { id: 'b2', mass: { value: m2, unit: 'kg' }, position: { x: 10, y: 0 }, velocity: { x: v2, y: 0 } }
            ],
            timeConfig: { duration: 2, sampleCount: 1000 }
        });
        const traj1 = r.trajectories[0]!;
        const traj2 = r.trajectories[1]!;
        const f1 = traj1[traj1.length - 1]!;
        const f2 = traj2[traj2.length - 1]!;

        // 碰后速度与解析解一致
        expect(f1.velocity.x).toBeCloseTo(expectedV1, 12);
        expect(f2.velocity.x).toBeCloseTo(expectedV2, 12);

        // 动量守恒: 用轨迹端点速度独立重算, 与初始动量对比
        const pInitial = m1 * v1 + m2 * v2;
        const pFinal = m1 * f1.velocity.x + m2 * f2.velocity.x;
        expect(Math.abs(pFinal - pInitial) / Math.abs(pInitial)).toBeLessThan(1e-12);

        // 动能守恒: Σ½mv² 前后相等 (弹性碰撞 e=1)
        const keInitial = 0.5 * m1 * v1 * v1 + 0.5 * m2 * v2 * v2;
        const keFinal = 0.5 * m1 * f1.velocity.x ** 2 + 0.5 * m2 * f2.velocity.x ** 2;
        expect(Math.abs(keFinal - keInitial) / keInitial).toBeLessThan(1e-12);
    });

    it('弹簧振子: 周期 T = 2π√(m/k) (由首过平衡位置时刻 = T/4 反推)', () => {
        // 教材结论: 简谐运动 x(t)=Acos(ωt), ω=√(k/m), 周期 T=2π√(m/k);
        // 从最大位移释放时, 首次回到平衡位置恰为 T/4
        const k = 100;
        const m = 4;
        const L0 = 1;
        const x0 = 0.1;
        const omega = Math.sqrt(k / m);
        const T = (2 * Math.PI) / omega;

        const r = spring.solve({
            id: 'theory-spring',
            model: 'spring-oscillator',
            bodies: [
                {
                    id: 'block',
                    mass: { value: m, unit: 'kg' },
                    position: { x: L0 + x0, y: 0 },
                    velocity: { x: 0, y: 0 }
                }
            ],
            constraints: { spring: { springConstant: k, naturalLength: L0, anchorPoint: { x: 0, y: 0 } } },
            timeConfig: { duration: 2 * T, sampleCount: 4000 }
        });
        const traj = r.trajectories[0]!;

        // 线性插值求首次位移由正变负的时刻 (即 x=0 的过零点)
        let crossing = NaN;
        for (let i = 1; i < traj.length; i++) {
            const dPrev = traj[i - 1]!.position.x - L0;
            const dCur = traj[i]!.position.x - L0;
            if (dPrev > 0 && dCur <= 0) {
                crossing = traj[i - 1]!.t + (dPrev / (dPrev - dCur)) * (traj[i]!.t - traj[i - 1]!.t);
                break;
            }
        }
        expect(Number.isNaN(crossing)).toBe(false);
        // 采样 dt=T/2000, 线性插值截断误差 ~dt² 量级, 相对误差上限取 1e-3
        expect(Math.abs(crossing - T / 4) / (T / 4)).toBeLessThan(1e-3);

        // 无阻尼简谐运动机械能守恒: E=½kA² 应恒定
        const energy = r.diagnostics.conservedQuantities.find(q => q.name === '机械能');
        expect(energy).toBeDefined();
        expect(energy!.initialValue).toBeCloseTo(0.5 * k * x0 * x0, 9);
        expect(energy!.maxDeviation / energy!.initialValue).toBeLessThan(1e-9);
    });
});

// ============================================================================
// 领域 3 · 电场 / 磁场 / 洛伦兹力
// ============================================================================
describe('领域 3 · 电场 / 磁场 / 洛伦兹力', () => {
    const uniformMagnetic = new UniformMagneticModel();
    const combined = new EMCombinedFieldModel();

    it('匀强磁场: 回旋半径 r = mv/(qB), 周期 T = 2πm/(qB)', () => {
        // 教材结论: 洛伦兹力提供向心力 qvB = mv²/r ⇒ r = mv/(qB);
        // 周期 T = 2πr/v = 2πm/(qB) 与速率无关
        const q = E_CHARGE;
        const m = ELECTRON_MASS;
        const B = 0.02;
        const v = 2e6;
        const expectedR = (m * v) / (q * B);
        const expectedT = (2 * Math.PI * m) / (q * B);

        const r = uniformMagnetic.solve({
            id: 'theory-cyclotron',
            model: 'uniform-magnetic-field',
            bodies: [
                {
                    id: 'electron',
                    mass: { value: m, unit: 'kg' },
                    charge: { value: q, unit: 'C' },
                    position: { x: 0, y: 0 },
                    velocity: { x: v, y: 0 }
                }
            ],
            environment: { magneticField: { enabled: true, fieldStrength: B, unit: 'T' } },
            constraints: {},
            timeConfig: { duration: expectedT, sampleCount: 2000 }
        });

        expect(r.diagnostics.maxValues.cyclotronRadius).toBeCloseTo(expectedR, 12);
        expect(r.diagnostics.maxValues.cyclotronPeriod).toBeCloseTo(expectedT, 12);

        // 几何自洽: 圆周过入射点, 离原点最远距离 = 直径 2r (t=T/2 处),
        // 解析采样只受浮点误差影响, 相对误差 ≤1e-9
        const maxDist = Math.max(...r.trajectories[0]!.map(p => Math.hypot(p.position.x, p.position.y)));
        expect(Math.abs(maxDist - 2 * expectedR) / (2 * expectedR)).toBeLessThan(1e-9);
    });

    it('速度选择器: 只有 v = E/B 的粒子做直线运动', () => {
        // 教材结论: 电场力与洛伦兹力反向, qE = qvB ⇒ 直线通过条件 v = E/B
        const q = E_CHARGE;
        const m = ELECTRON_MASS;
        const Bz = 1e-3;
        const Ey = 100;
        const vSelector = Ey / Bz;
        const duration = 1e-6;

        const base: PhysicsProblem = {
            id: 'theory-selector',
            model: 'em-combined-field',
            bodies: [
                {
                    id: 'particle',
                    mass: { value: m, unit: 'kg' },
                    charge: { value: q, unit: 'C' },
                    position: { x: 0, y: 0 },
                    velocity: { x: vSelector, y: 0 }
                }
            ],
            environment: {
                electricField: { enabled: true, fieldVector: { x: 0, y: Ey } },
                magneticField: { enabled: true, fieldStrength: Bz }
            },
            timeConfig: { duration, sampleCount: 100 }
        };

        const straight = combined.solve(base);
        // v=E/B: 全程 y 不偏转 (解析路径, 数值上应为精确 0)
        for (const p of straight.trajectories[0]!) expect(Math.abs(p.position.y)).toBeLessThan(1e-12);
        const lastStraight = straight.trajectories[0]!.at(-1)!;
        expect(lastStraight.position.x).toBeCloseTo(vSelector * duration, 12);

        // v₀ = E/B/2: 漂移系中做半径 r' = m(v_E − v₀)/(qB) 的圆周运动,
        // y 方向振幅 = 2r' (漂移沿 x, 不叠加到 y)
        const halfV = vSelector / 2;
        const rRel = (m * (vSelector - halfV)) / (q * Bz);
        const deflected = combined.solve({
            ...base,
            bodies: [{ ...base.bodies[0]!, velocity: { x: halfV, y: 0 } }]
        });
        const maxAbsY = Math.max(...deflected.trajectories[0]!.map(p => Math.abs(p.position.y)));
        // 采样离散使峰值可能略欠, 允许 5% 相对误差
        expect(Math.abs(maxAbsY - 2 * rRel) / (2 * rRel)).toBeLessThan(0.05);
    });
});

// ============================================================================
// 领域 4 · 电路与电磁感应
// ============================================================================
describe('领域 4 · 电路与电磁感应', () => {
    const circuit = new CircuitModel();
    const capacitor = new CapacitorChargeModel();
    const induction = new EMInductionModel();

    it('闭合电路欧姆定律: I = E/(R+r), 端电压 U = E − Ir', () => {
        // 教材结论: 闭合回路 I = E/(R+r); 端电压 U = IR = E − Ir
        const emf = 6;
        const r = 0.5;
        const R = 2.5;
        const expectedI = emf / (R + r);
        const expectedU = emf - expectedI * r;

        const result = circuit.solve({
            id: 'theory-circuit',
            model: 'circuit',
            bodies: [
                { id: 'wire', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
            ],
            constraints: {
                circuit: { emf, internalResistance: r, resistors: [{ resistance: R, connection: 'series' }] }
            },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        });

        expect(result.diagnostics.maxValues.current).toBeCloseTo(expectedI, 12);
        expect(result.diagnostics.maxValues.terminalVoltage).toBeCloseTo(expectedU, 12);
        // 端电压也可由外电阻在电流上的压降 U=IR 独立核对
        expect(result.diagnostics.maxValues.terminalVoltage).toBeCloseTo(expectedI * R, 12);
    });

    it('RC 充电: 时间常数 τ = RC, 且 t=τ 时 U_C = E(1−e⁻¹)', () => {
        // 教材结论: RC 串联充电 U_C(t) = E(1−e^(−t/τ)), τ = RC
        const R = 4700;
        const C = 2.2e-6;
        const emf = 6;
        const tau = R * C;
        const timeSpanTau = 5;
        const sampleCount = 120;

        const result = capacitor.solve({
            id: 'theory-rc',
            model: 'capacitor-charge',
            bodies: [{ id: 'cap', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
            constraints: {
                capacitor: { resistance: R, capacitance: C, emf, mode: 'charge', sampleCount, timeSpanTau }
            },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        });

        expect(result.diagnostics.maxValues.tau).toBeCloseTo(tau, 12);

        // 曲线采样步长 dt = 5τ/120 = τ/24, 故第 24 个采样点恰为 t=τ
        const atTau = result.charts.Uc_t!.points[24]!;
        expect(atTau.x).toBeCloseTo(tau, 6);
        // 图表数值保留 6 位小数, 因此绝对误差上限 1e-5
        expect(atTau.y).toBeCloseTo(emf * (1 - Math.exp(-1)), 5);
    });

    it('法拉第电磁感应: 交变磁通产生的峰值电动势 ε = N·B·A·ω', () => {
        // 教材结论: Φ = N·B·A·cos(ωt) ⇒ ε = −dΦ/dt = N·B·A·ω·sin(ωt), 峰值 ε₀ = N·B·A·ω
        // 模型模拟的是 50 Hz 工频交变磁场, 故 ω = 2πf, f = 50 Hz
        const N = 200;
        const B = 0.05;
        const A = 0.02;
        const f = 50;
        const omega = 2 * Math.PI * f;
        const expectedPeak = N * B * A * omega;

        const result = induction.solve({
            id: 'theory-faraday',
            model: 'em-induction',
            bodies: [
                { id: 'coil', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
            ],
            constraints: { emInduction: { magneticField: B, area: A, turns: N } },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        });

        expect(result.diagnostics.maxValues.emfPeak).toBeCloseTo(expectedPeak, 9);
        // 角频率自身也应等于 2πf
        expect(result.diagnostics.maxValues.angularFreq).toBeCloseTo(omega, 9);
    });
});

// ============================================================================
// 领域 5 · 波动与干涉衍射
// ============================================================================
describe('领域 5 · 波动与干涉衍射', () => {
    const singleSlit = new SingleSlitModel();
    const interference = new InterferenceModel();
    const mechanicalWave = new MechanicalWaveModel();

    function makeProblem(
        modelType: string,
        constraints: Record<string, unknown>,
        duration = 1,
        sampleCount = 10
    ): PhysicsProblem {
        return {
            id: `theory-${modelType}`,
            model: modelType as PhysicsProblem['model'],
            bodies: [
                { id: 'light', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
            ],
            constraints: constraints as PhysicsProblem['constraints'],
            environment: {},
            timeConfig: { duration, sampleCount }
        };
    }

    it('单缝衍射: 第一极小 sinθ₁ = λ/a, 中央明纹宽度 ≈ 2λL/a', () => {
        // 教材结论: 夫琅禾费单缝衍射暗纹条件 a·sinθ = kλ, 第一极小 k=1 ⇒ sinθ₁ = λ/a;
        // 中央主极大张角 2θ₁, 屏上宽度 Δx = 2L·tanθ₁ ≈ 2λL/a (小角近似)
        const aMm = 0.2;
        const lambdaNm = 632.8;
        const L = 1.5;
        const a = aMm * 1e-3;
        const lambda = lambdaNm * 1e-9;

        const expectedSin = lambda / a;
        const expectedWidthMm = ((2 * lambda * L) / a) * 1e3;

        const r = singleSlit.solve(
            makeProblem('single-slit', { singleSlit: { slitWidth: aMm, wavelength: lambdaNm, screenDist: L } })
        );

        expect(r.diagnostics.maxValues.sinTheta1).toBeCloseTo(expectedSin, 12);
        // 模型用精确几何 2L·tanθ₁, 与教材小角近似相差 (λ/a)²/2 ≈ 5e-6, 故上限取 1e-4
        expect(Math.abs(r.diagnostics.maxValues.centralWidthMm - expectedWidthMm) / expectedWidthMm).toBeLessThan(1e-4);
    });

    it('双缝干涉: 条纹间距 Δx = λL/d', () => {
        // 教材结论: 双缝干涉相邻明纹间距 Δx = λL/d (λ 波长, L 屏距, d 缝距)
        const lambdaNm = 589;
        const dMm = 0.3;
        const L = 1.2;
        const expectedMm = ((lambdaNm * 1e-9 * L) / (dMm * 1e-3)) * 1e3; // 2.356 mm

        const r = interference.solve(
            makeProblem('interference', {
                interference: { wavelengthNm: lambdaNm, slitSeparationMm: dMm, screenDistanceM: L }
            })
        );

        expect(r.diagnostics.maxValues.deltaYmm).toBeCloseTo(expectedMm, 9);
        // 关键帧中第 1 级明纹相对中央明纹的偏移应等于同一间距
        const firstOrder = r.keyframes.find(k => k.label.includes('第 1 级明纹'));
        expect(firstOrder).toBeDefined();
        expect(firstOrder!.position.x).toBeCloseTo(expectedMm, 9);
    });

    it('机械波: 波速 v = λf', () => {
        // 教材结论: 波在介质中传播一个周期前进一个波长 ⇒ v = λ/T = λf
        const f = 440;
        const lambda = 0.78;
        const expected = lambda * f; // 343.2 m/s

        const r = mechanicalWave.solve(
            makeProblem(
                'mechanical-wave',
                { wave: { mode: 'transverse', amplitude: 0.01, frequency: f, wavelength: lambda } },
                1,
                200
            )
        );

        expect(r.diagnostics.maxValues.waveSpeed).toBeCloseTo(expected, 9);
        // 频率、波长读数应与输入一致 (v=λf 的两个自变量未被改写)
        expect(r.diagnostics.maxValues.frequency).toBeCloseTo(f, 9);
        expect(r.diagnostics.maxValues.wavelength).toBeCloseTo(lambda, 9);
    });
});

// ============================================================================
// 领域 6 · 几何光学
// ============================================================================
describe('领域 6 · 几何光学', () => {
    const model = new RefractionModel();

    function makeProblem(n1: number, n2: number, incidentAngleDeg: number): PhysicsProblem {
        return {
            id: 'theory-refraction',
            model: 'refraction',
            bodies: [
                { id: 'light', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
            ],
            constraints: { refraction: { n1, n2, incidentAngleDeg } },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        };
    }

    it('折射定律: n₁sinθ₁ = n₂sinθ₂', () => {
        // 教材结论 (斯涅尔定律): n₁sinθ₁ = n₂sinθ₂
        const n1 = 1.0;
        const n2 = 1.52;
        const theta1Deg = 40;
        const theta1 = theta1Deg * DEG;
        const expectedSin2 = (n1 / n2) * Math.sin(theta1);
        const expectedTheta2Deg = Math.asin(expectedSin2) / DEG;

        const r = model.solve(makeProblem(n1, n2, theta1Deg));

        expect(r.diagnostics.maxValues.sinTheta2).toBeCloseTo(expectedSin2, 12);
        expect(r.diagnostics.maxValues.refractionAngleDeg).toBeCloseTo(expectedTheta2Deg, 12);
        // 等式本身: n₁sinθ₁ 与 n₂sinθ₂ 相等
        expect(n2 * r.diagnostics.maxValues.sinTheta2).toBeCloseTo(n1 * Math.sin(theta1), 12);
    });

    it('全反射临界角: sinC = n₂/n₁', () => {
        // 教材结论: 光由光密介质射向光疏介质, 折射角达 90° 时 sinC = n₂/n₁
        const n1 = 1.52;
        const n2 = 1.0;
        const expectedCritical = Math.asin(n2 / n1) / DEG; // ≈ 41.14°

        const belowCritical = model.solve(makeProblem(n1, n2, 30));
        expect(belowCritical.diagnostics.maxValues.criticalAngleDeg).toBeCloseTo(expectedCritical, 12);
        expect(belowCritical.diagnostics.maxValues.totalInternalReflection).toBe(0);

        // 入射角超过临界角 → 全反射
        const aboveCritical = model.solve(makeProblem(n1, n2, 45));
        expect(aboveCritical.diagnostics.maxValues.totalInternalReflection).toBe(1);
    });
});

// ============================================================================
// 领域 7 · 热力学与分子运动
// ============================================================================
describe('领域 7 · 热力学与分子运动', () => {
    const model = new GasLawModel();

    const p0 = 120e3; // Pa
    const V0 = 0.03; // m³
    const T0 = 300; // K
    // 理想气体状态方程 pV=nRT 反推物质的量 (独立于模型的曲线计算)
    const n = (p0 * V0) / (R_GAS * T0);

    function makeProblem(mode: 'isothermal' | 'isobaric' | 'isochoric'): PhysicsProblem {
        return {
            id: `theory-gas-${mode}`,
            model: 'gas-law',
            bodies: [{ id: 'gas', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }],
            constraints: {
                gasLaw: { moles: n, mode, initialPressure: p0, initialVolume: V0, initialTemperature: T0 }
            },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        };
    }

    it('玻意耳定律 (等温): p₁V₁ = p₂V₂, 且满足 pV = nRT', () => {
        // 教材结论: 一定质量理想气体等温过程 pV=const;
        // 状态方程 pV = nRT 给出初态一致性
        const r = model.solve(makeProblem('isothermal'));
        const mv = r.diagnostics.maxValues;

        expect(mv.initialPressurePa * mv.initialVolumeM3).toBeCloseTo(p0 * V0, 3);
        expect(mv.initialPressurePa * mv.initialVolumeM3).toBeCloseTo(n * R_GAS * T0, 3);
        // 等温: 初末态 pV 相等 (此处 V 减半 ⇒ p 加倍)
        expect(Math.abs(mv.finalPressurePa * mv.finalVolumeM3 - p0 * V0) / (p0 * V0)).toBeLessThan(1e-12);
        expect(mv.finalTemperatureK).toBeCloseTo(T0, 12);
    });

    it('盖-吕萨克定律 (等压): V₁/T₁ = V₂/T₂', () => {
        // 教材结论: 等压过程 V/T=const; 等容过程则由查理定律 p/T=const
        const r = model.solve(makeProblem('isobaric'));
        const mv = r.diagnostics.maxValues;

        expect(mv.finalPressurePa).toBeCloseTo(p0, 9);
        const ratioInitial = mv.initialVolumeM3 / mv.initialTemperatureK;
        const ratioFinal = mv.finalVolumeM3 / mv.finalTemperatureK;
        expect(Math.abs(ratioFinal - ratioInitial) / ratioInitial).toBeLessThan(1e-12);
        // 体积减半 ⇒ 温度减半
        expect(mv.finalTemperatureK).toBeCloseTo(T0 / 2, 9);
    });
});

// ============================================================================
// 领域 8 · 原子物理
// ============================================================================
describe('领域 8 · 原子物理', () => {
    const bohr = new BohrModel();
    const photoelectric = new PhotoelectricModel();

    // 由基本常量独立推出氢原子基态能量:
    //   E₁ = −mₑe⁴/(8ε₀²h²) (焦耳), 除以 e 得 eV
    // 与教材 -13.6 eV 的差别仅来自有效数字 (常数推导 ≈ -13.6057 eV, 相对差 4.2e-4)
    const E1_J = -(ELECTRON_MASS * E_CHARGE ** 4) / (8 * EPSILON0 ** 2 * H_PLANCK ** 2);
    const E1_EV = E1_J / E_CHARGE;
    const energyLevelEV = (n: number) => E1_EV / (n * n);

    it('氢原子能级 Eₙ = −13.6/n² eV, 跃迁光子 ΔE = E_高 − E_低', () => {
        const r = bohr.solve({
            id: 'theory-bohr',
            model: 'bohr-model',
            bodies: [
                { id: 'electron', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
            ],
            constraints: { bohr: { series: 'Balmer', maxN: 5 } },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        });

        const levels = r.charts.x_t!.points;
        // 能级读数保留 3 位小数, 允许 1e-3 的相对偏差 (含教材 13.6 eV 的截断)
        for (const [i, nVal] of [1, 2, 3].entries()) {
            const expected = energyLevelEV(nVal);
            expect(Math.abs(levels[i]!.y - expected) / Math.abs(expected)).toBeLessThan(1e-3);
        }

        // Hα (n=3→2): 光子能量 = E₃ − E₂; 波长 λ = hc/ΔE
        const deltaE = energyLevelEV(3) - energyLevelEV(2);
        const hAlpha = r.keyframes.find(k => k.label === 'Hα');
        expect(hAlpha).toBeDefined();
        expect(Math.abs(hAlpha!.position.y - deltaE) / deltaE).toBeLessThan(1e-3);

        const expectedLambdaNm = ((H_PLANCK * C_LIGHT) / (deltaE * E_CHARGE)) * 1e9;
        expect(Math.abs(r.charts.y_t!.points[0]!.y - expectedLambdaNm) / expectedLambdaNm).toBeLessThan(1e-3);
    });

    it('光电效应: 极限频率 ν₀ = W₀/h, 最大初动能 E_kmax = hν − W₀', () => {
        // 教材结论 (爱因斯坦光电方程): E_kmax = hν − W₀, 令 E_kmax=0 得红限 ν₀ = W₀/h
        const workFunctionEV = 2.3;
        const hOverE = H_PLANCK / E_CHARGE; // eV·s
        const expectedThresholdTHz = workFunctionEV / hOverE / 1e12;

        const r = photoelectric.solve({
            id: 'theory-photoelectric',
            model: 'photoelectric',
            bodies: [
                { id: 'electron', mass: { value: 1, unit: 'kg' }, position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } }
            ],
            constraints: { photoelectric: { workFunction: workFunctionEV, freqMinTHz: 300, freqMaxTHz: 1500 } },
            environment: {},
            timeConfig: { duration: 1, sampleCount: 10 }
        });

        expect(r.diagnostics.maxValues.thresholdFrequency_THz).toBeCloseTo(expectedThresholdTHz, 9);

        // 取 ν = 1200 THz: E_kmax = hν − W₀
        const nuTHz = 1200;
        // h/e 单位 V·s, 乘频率即得截止电压 (V), 数值上等于最大初动能 (eV)
        const expectedEkEV = hOverE * nuTHz * 1e12 - workFunctionEV;
        const point = r.charts.y_t!.points.find(p => Math.abs(p.x - nuTHz) < 1e-3);
        expect(point).toBeDefined();
        // 图表保留 4 位小数 (eV), 相对误差上限取 1e-4
        expect(Math.abs(point!.y - expectedEkEV) / expectedEkEV).toBeLessThan(1e-4);
        // 截止电压 U_c = E_kmax/e, 数值上 (V) 与 E_kmax (eV) 相等
        const voltagePoint = r.charts.x_t!.points.find(p => Math.abs(p.x - nuTHz) < 1e-3);
        expect(voltagePoint).toBeDefined();
        expect(voltagePoint!.y).toBeCloseTo(expectedEkEV, 4);
    });
});
