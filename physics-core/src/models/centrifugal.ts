import type { PhysicsProblem } from '../types/problem.js';
import { kineticEnergy } from '../physics/kinematics.js';
import type { SimulationResult, TrajectoryPoint, Keyframe, ChartSeries, ForceDiagram } from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';
import { PhysicsModelBase } from './base.js';
import { PHYSICS_CONSTANTS } from '../units/constants.js';

/**
 * 离心现象模型 — 必修二 §2
 *
 * 物体在水平转盘上距轴心 r 处随盘做匀速圆周运动, 向心力由 静摩擦 提供:
 *   F_需 = m·ω²·r
 *   F_实,max = μ·m·g
 *
 * 当 ω 较小时, F_需 ≤ F_实,max, 物体做圆周运动 (相对转盘静止).
 * 当 ω 大到 F_需 > F_实,max, 向心力不足, 物体沿切线 (惯性) 向外滑出 → 离心运动.
 *
 * 临界角速度: ω_crit = √(μ·g/r)
 * 临界线速度: v_crit = √(μ·g·r)
 *
 * 本模型:
 *   1. 静态演示 (物块随转盘圆周运动, 不超过临界)
 *   2. 若超过临界, 从初始位置沿切线匀速离开
 */
export class CentrifugalModel extends PhysicsModelBase {
    readonly name = '离心现象';
    readonly version = '1.0.0';
    readonly description = '转盘上物块因向心力不足沿惯性方向滑出的离心运动 (F_实 < m·ω²·r)';
    readonly modelType = 'centrifugal' as const;
    readonly assumptions = [
        '物块初始相对转盘静止，且位于转盘半径 r 处',
        '转盘水平，物块竖直方向合力为 0',
        '超出最大静摩擦时，从 t=0 释放，随后忽略平面内作用力'
    ];
    readonly applicableRange = '洗衣机脱水桶、棉花糖机、超速弯道、汽车打滑、离心沉淀';
    readonly errorSources = ['转盘并非绝对水平', '摩擦系数随速度变化', '物块形状非质点 (转动惯量)'];
    readonly requiredParameters: ParameterSpec[] = [
        { name: 'mass', description: '物块质量 m (kg)', unit: 'kg', required: true, min: 0 },
        { name: 'radius', description: '物块所在旋转半径 r (m)', unit: 'm', required: true, min: 0 },
        { name: 'angularSpeed', description: '转盘角速度 ω (rad/s)', unit: 'rad/s', required: true, min: 0 },
        { name: 'frictionCoeff', description: '物块与转盘静摩擦系数 μ', unit: '', required: true, min: 0 },
        {
            name: 'gravity',
            description: '重力加速度 (m/s²)',
            unit: 'm/s²',
            required: false,
            defaultValue: PHYSICS_CONSTANTS.g.value,
            min: 0
        }
    ];

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);

        const c = problem.constraints?.centrifugal;
        if (!c) throw new Error('离心现象模型需要 constraints.centrifugal 配置');

        const m = c.mass;
        const r0 = c.radius;
        const omega = c.angularSpeed;
        const mu = c.frictionCoeff;
        const g = c.gravity ?? PHYSICS_CONSTANTS.g.value;

        if (m <= 0) throw new Error('离心模型: 质量 mass 必须为正');
        if (r0 <= 0) throw new Error('离心模型: 半径 radius 必须为正');
        if (omega < 0) throw new Error('离心模型: 角速度 angularSpeed 必须为非负');
        if (mu < 0) throw new Error('离心模型: 摩擦系数 frictionCoeff 必须为非负');
        if (g <= 0) throw new Error('离心模型: gravity 必须为正');

        const duration = problem.timeConfig.duration;
        const sampleCount = problem.timeConfig.sampleCount ?? 1000;
        const dt = duration / sampleCount;

        // 物理量
        const F_required = m * omega * omega * r0; // m·ω²·r
        const F_fricMax = mu * m * g;
        const omegaCrit = Math.sqrt((mu * g) / r0); // 临界角速度
        const vCrit = Math.sqrt(mu * g * r0); // 临界线速度
        const willSlip = omega > omegaCrit;
        const safetyFactor = F_fricMax / (F_required > 0 ? F_required : 1); // 安全系数 (≥1 安全)

        // 固定角速度的输入在初始时刻已确定是否释放，与轨迹采样数无关。
        const tSlip = willSlip ? 0 : -1;
        const slipR = willSlip ? r0 : -1;
        const speed = omega * r0;
        const energy = kineticEnergy(m, speed);

        const stateAt = (t: number): TrajectoryPoint => {
            if (willSlip) {
                return {
                    t,
                    position: { x: r0, y: speed * (t - tSlip) },
                    velocity: { x: 0, y: speed },
                    acceleration: { x: 0, y: 0 },
                    kineticEnergy: energy
                };
            }

            const cos = Math.cos(omega * t);
            const sin = Math.sin(omega * t);
            return {
                t,
                position: { x: r0 * cos, y: r0 * sin },
                velocity: { x: -speed * sin, y: speed * cos },
                acceleration: { x: -omega * speed * cos, y: -omega * speed * sin },
                kineticEnergy: energy
            };
        };

        const trajectory = Array.from({ length: sampleCount + 1 }, (_, i) =>
            stateAt(i === sampleCount ? duration : i * dt)
        );
        const initial = trajectory[0];
        const keyframes: Keyframe[] = [
            {
                label: '起点',
                t: 0,
                position: initial.position,
                velocity: initial.velocity,
                description: willSlip
                    ? `ω=${omega.toFixed(2)} rad/s > ω_crit=${omegaCrit.toFixed(2)} rad/s → 物块立即释放`
                    : `ω=${omega.toFixed(2)} rad/s ≤ ω_crit=${omegaCrit.toFixed(2)} rad/s → 物块随盘做圆周运动`
            }
        ];

        if (willSlip) {
            keyframes.push({
                label: '开始滑动',
                t: tSlip,
                position: initial.position,
                velocity: initial.velocity,
                description: `F_需=${F_required.toFixed(2)} N > F_实,max=${F_fricMax.toFixed(2)} N，释放后沿初始切线匀速运动`
            });
        } else if (omega > 0) {
            for (const quarter of [1, 2, 3]) {
                const t = (quarter * Math.PI) / (2 * omega);
                if (t > duration) break;
                const point = stateAt(t);
                keyframes.push({
                    label: `${quarter}/4 周`,
                    t,
                    position: point.position,
                    velocity: point.velocity,
                    description: `圆周运动: r=const, ω=${omega.toFixed(2)}rad/s`
                });
            }
        }

        keyframes.push({
            label: '终点',
            t: duration,
            position: trajectory[trajectory.length - 1].position,
            velocity: trajectory[trajectory.length - 1].velocity,
            description: willSlip ? `t=${duration}s 物块沿初始切线匀速运动` : `t=${duration}s 物块随盘转动`
        });

        // ===== 图表 =====

        // 1. omega_critical_curve: 临界 ω vs √r 曲线 (ω_crit = √(μ·g/r) → 1/√r 双曲线)
        const omega_critical_curve: ChartSeries = {
            xLabel: '半径 r (m)',
            xUnit: 'm',
            yLabel: '临界角速度 ω_crit (rad/s)',
            yUnit: 'rad/s',
            points: Array.from({ length: 80 }, (_, i) => {
                const rr = 0.1 + ((5 - 0.1) * i) / 79;
                return { x: rr, y: Math.sqrt((mu * g) / rr) };
            })
        };

        // 2. centrifugal_traj: 物块惯性系轨迹 (x-y)
        const centrifugal_traj: ChartSeries = {
            xLabel: 'x',
            xUnit: 'm',
            yLabel: 'y',
            yUnit: 'm',
            points: trajectory.map(p => ({ x: p.position.x, y: p.position.y }))
        };

        // 3. required_vs_provided: F_需 vs F_实,max 随半径变化
        const required_vs_provided: ChartSeries = {
            xLabel: '半径 r (m)',
            xUnit: 'm',
            yLabel: '向心力 F_需 (N)',
            yUnit: 'N',
            points: Array.from({ length: 80 }, (_, i) => {
                const rr = 0.1 + ((5 - 0.1) * i) / 79;
                return { x: rr, y: m * omega * omega * rr };
            })
        };

        // 4. slip_diagnostics: 滑动是否判定边界 (按半径扫描, "是否会滑动")
        const slip_diagnostics: ChartSeries = {
            xLabel: '半径 r (m)',
            xUnit: 'm',
            yLabel: '安全系数 = F_实,max / F_需',
            yUnit: '',
            points: Array.from({ length: 80 }, (_, i) => {
                const rr = 0.1 + ((5 - 0.1) * i) / 79;
                const F_now = m * omega * omega * rr;
                return { x: rr, y: F_fricMax / (F_now > 0 ? F_now : 1) };
            })
        };

        // 静态示意: 转盘 + 物块位置
        const staticCircle: ChartSeries = {
            xLabel: 'x',
            xUnit: 'm',
            yLabel: 'y',
            yUnit: 'm',
            points: Array.from({ length: 128 }, (_, i) => {
                const a = (2 * Math.PI * i) / 127;
                return { x: r0 * Math.cos(a), y: r0 * Math.sin(a) };
            })
        };

        // 释放后水平合力为零，所需向心力和静摩擦上限仅用于判据。
        const forceDiagram: ForceDiagram = {
            bodyId: problem.bodies[0]?.id ?? 'block-forces',
            forces: [
                {
                    name: '静摩擦力',
                    vector: { x: willSlip ? 0 : -F_required, y: 0 },
                    magnitude: willSlip ? 0 : F_required,
                    unit: 'N'
                },
                { name: '法向支持力 N = mg', vector: { x: 0, y: m * g }, magnitude: m * g, unit: 'N' },
                { name: '重力 mg', vector: { x: 0, y: -m * g }, magnitude: m * g, unit: 'N' }
            ],
            netForce: { x: willSlip ? 0 : -F_required, y: 0 }
        };

        return {
            meta: this.makeMeta('analytical'),
            trajectories: [trajectory],
            keyframes,
            charts: {
                omega_critical_curve,
                centrifugal_traj,
                required_vs_provided,
                slip_diagnostics,
                'static-diagram': staticCircle,
                force_diagram: forceDiagram
            },
            diagnostics: {
                conservedQuantities: willSlip
                    ? []
                    : [
                          {
                              name: '圆周运动角速度',
                              law: '转盘匀速转动时物块 ω 恒定',
                              initialValue: omega,
                              finalValue: omega,
                              maxDeviation: 0,
                              tolerance: 1e-9,
                              conserved: true
                          },
                          {
                              name: '圆周运动半径',
                              law: '物块不滑动时 r 恒定',
                              initialValue: r0,
                              finalValue: r0,
                              maxDeviation: 0,
                              tolerance: 1e-9,
                              conserved: true
                          }
                      ],
                maxValues: {
                    F_required,
                    F_fricMax,
                    omegaCrit,
                    vCrit,
                    omega,
                    r0,
                    safetyFactor,
                    slipStartT: tSlip,
                    slipStartR: slipR
                },
                rangeCheck: {
                    withinRange: true,
                    warnings: willSlip
                        ? [
                              `ω=${omega.toFixed(2)}rad/s > ω_crit=${omegaCrit.toFixed(2)}rad/s: 物块会滑动 (F_需=${F_required.toFixed(2)}N > F_实,max=${F_fricMax.toFixed(2)}N)`
                          ]
                        : []
                }
            },
            explanation: {
                summary: willSlip
                    ? `离心运动: m=${m}kg, r=${r0}m, ω=${omega.toFixed(2)}rad/s, F_需=${F_required.toFixed(2)}N > F_实,max=${F_fricMax.toFixed(2)}N (μg=${mu}×${g})`
                    : `不离心: m=${m}kg, r=${r0}m, ω=${omega.toFixed(2)}rad/s ≤ ω_crit=${omegaCrit.toFixed(2)}rad/s, F_需=${F_required.toFixed(2)}N ≤ F_实,max=${F_fricMax.toFixed(2)}N`,
                steps: [
                    {
                        order: 1,
                        description: '物块在转盘上做圆周运动，所需向心力 F_需 = m·ω²·r',
                        formula: 'F_需 = m·ω²·r',
                        calculation: `F_需 = ${m} × ${omega.toFixed(2)}² × ${r0} = ${F_required.toFixed(2)} N`,
                        result: `F_需 = ${F_required.toFixed(2)} N`
                    },
                    {
                        order: 2,
                        description: '实际能提供的最大静摩擦 F_实,max = μ·m·g',
                        formula: 'F_实,max = μ·m·g',
                        calculation: `F_实,max = ${mu} × ${m} × ${g} = ${F_fricMax.toFixed(2)} N`,
                        result: `F_实,max = ${F_fricMax.toFixed(2)} N`
                    },
                    {
                        order: 3,
                        description: '离心判据: 是否 F_需 > F_实,max',
                        formula: 'F_需 > F_实,max → 离心',
                        calculation: `${F_required.toFixed(2)} N ${willSlip ? '>' : '≤'} ${F_fricMax.toFixed(2)} N`,
                        result: willSlip ? '物块做离心运动 (向外滑动)' : '物块随盘做圆周运动'
                    },
                    {
                        order: 4,
                        description: '临界角速度: ω_crit = √(μ·g/r)',
                        formula: 'ω_crit = √(μ·g/r)',
                        calculation: `ω_crit = √(${mu}×${g}/${r0}) = ${omegaCrit.toFixed(2)} rad/s`,
                        result: `临界线速度 v_crit = ${vCrit.toFixed(2)} m/s`
                    },
                    {
                        order: 5,
                        description: '应用实例: 棉花糖机、超速弯道打滑、洗衣机脱水',
                        formula: '离心现象随处可见'
                    }
                ],
                formulas: [
                    {
                        name: '所需向心力',
                        formula: 'F_需 = m·ω²·r',
                        variables: {
                            m: { value: m, unit: 'kg' },
                            ω: { value: omega, unit: 'rad/s' },
                            r: { value: r0, unit: 'm' },
                            F_需: { value: F_required, unit: 'N' }
                        }
                    },
                    {
                        name: '最大静摩擦',
                        formula: 'F_实,max = μ·m·g',
                        variables: {
                            μ: { value: mu, unit: '' },
                            m: { value: m, unit: 'kg' },
                            g: { value: g, unit: 'm/s²' },
                            'F_实,max': { value: F_fricMax, unit: 'N' }
                        }
                    },
                    {
                        name: '临界角速度',
                        formula: 'ω_crit = √(μ·g/r)',
                        variables: {
                            ω_crit: { value: omegaCrit, unit: 'rad/s' },
                            μ: { value: mu, unit: '' },
                            g: { value: g, unit: 'm/s²' },
                            r: { value: r0, unit: 'm' }
                        }
                    }
                ]
            },
            errors: [],
            warnings: willSlip ? [`物块做离心运动: t=${tSlip}s 起滑动`] : []
        };
    }
}
