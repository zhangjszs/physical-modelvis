import type { PhysicsProblem } from '../types/problem.js';
import { kineticEnergy } from '../physics/kinematics.js';
import type {
    SimulationResult,
    TrajectoryPoint,
    Keyframe,
    ChartSeries,
    ConservedQuantity,
    ExplanationStep
} from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';
import { PhysicsModelBase } from './base.js';
import { PHYSICS_CONSTANTS } from '../units/constants.js';

/**
 * Velocity Verlet 子步进时每个子步允许的最大相位推进 ω·dt_sub。
 *
 * Verlet 稳定区间约 ω·dt < 2; 取 0.2 留足裕度, 使能量漂移在教学时长内可忽略。
 */
const MAX_PHASE_ADVANCE = 0.2;

/** 单个输出采样区间内允许的最大子步数 (兜底, 防止极端参数下计算量失控) */
const MAX_SUB_STEPS = 500;

/**
 * 单摆模型 — 简谐运动 (选必一 第二章)
 *
 * 运动方程 (极坐标)：θ̈ = −(g/L)·sinθ
 * 小角度近似 (θ < 15°)：θ̈ ≈ −(g/L)·θ  →  ω = √(g/L),  T = 2π√(L/g)
 *
 * 使用 Velocity Verlet 数值积分：
 *   - 无阻尼 (damping=0): 精确辛积分，能量守恒 < 0.1%
 *   - 有阻尼 (damping>0): a(t+dt) 用旧 ω 估算 (一阶近似，对强阻尼有微弱偏差)
 *
 * 能量：E = ½m·v² + m·g·L·(1 − cosθ)
 * 小角度时近似守恒；大角度时 Verlet 辛结构保持长期能量振荡有界
 */
export class SimplePendulumModel extends PhysicsModelBase {
    readonly name = '单摆 (简谐运动)';
    readonly version = '1.0.0';
    readonly description = '单摆的简谐运动，展示周期、振幅、能量转换';
    readonly modelType = 'simple-pendulum' as const;
    readonly assumptions = ['摆线轻质不可伸长', '摆球视为质点', '忽略空气阻力', '悬点固定'];
    readonly applicableRange = '小角度 (<15°) 近似简谐；任意角度用数值解';
    readonly errorSources = ['大角度时实际周期 T = 2π√(L/g)·[1 + (1/16)θ₀² + ...]', '摆线质量、空气阻力', '悬点摩擦'];
    readonly requiredParameters: ParameterSpec[] = [
        // length / g 均作除数 (√(L/g), −g/L), 取 0 会产出 NaN/Inf → 下界开区间
        { name: 'length', description: '摆长 L (m)', unit: 'm', required: true, min: 0, exclusiveMin: true },
        { name: 'g', description: '重力加速度 (m/s²)', unit: 'm/s²', required: true, min: 0, exclusiveMin: true },
        { name: 'initialAngle', description: '初始摆角 (度)', unit: '°', required: true },
        { name: 'duration', description: '模拟时长 (s)', unit: 's', required: true, min: 0 }
    ];

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);

        const body = problem.bodies[0];
        const pc = problem.constraints?.simplePendulum;
        if (!pc) throw new Error('单摆模型需要 simplePendulum 约束配置');

        const L = pc.length;
        const g = pc.g ?? PHYSICS_CONSTANTS.g.value;
        const mass = body.mass.value;
        const theta0Rad = (pc.initialAngleDeg * Math.PI) / 180;
        const damping = pc.damping ?? 0;

        const duration = problem.timeConfig.duration;
        const sampleCount = problem.timeConfig.sampleCount ?? 1000;
        const dt = duration / sampleCount;

        // 初始条件：悬点 pivot，摆球在 (pivot.x + L·sinθ, pivot.y + L·cosθ)
        // 屏幕 y 向下为正；θ=0 时摆球竖直向下 (y = pivot.y + L)
        // 使用极坐标 θ (偏离竖直方向的角度)
        let theta = theta0Rad;
        let omega = pc.initialOmega ?? 0; // 初始角速度 (dθ/dt)
        const pivot = pc.pivot ?? { x: 0, y: 0 };

        // 一致性校验：body.position 必须与 (pivot + L·sinθ, pivot.y + L·cosθ) 匹配
        // (避免 scene 构建时 body 位置与 pivot/initialAngle 不一致)
        const expectedX = pivot.x + L * Math.sin(theta0Rad);
        const expectedY = pivot.y + L * Math.cos(theta0Rad);
        const posTolerance = 1e-6;
        let pivotWarning: string | null = null;
        if (
            Math.abs(body.position.x - expectedX) > posTolerance ||
            Math.abs(body.position.y - expectedY) > posTolerance
        ) {
            // 不抛出异常 (向后兼容默认 pivot={0,0} 的历史 scene)
            // 仅标记警告：实际 simulation 以 pivot + initialAngle 为准
            pivotWarning = `body.position (${body.position.x.toFixed(3)}, ${body.position.y.toFixed(3)}) 与 pivot+initialAngle 推导值 (${expectedX.toFixed(3)}, ${expectedY.toFixed(3)}) 不一致`;
        }

        // 解析小角度周期 (用于参考)
        const Tsmall = 2 * Math.PI * Math.sqrt(L / g);
        const omegaSmall = Math.sqrt(g / L);

        /**
         * Verlet 稳定性守卫: ω·dt 必须远小于 2。
         *
         * 小 L / 大 g 配大 duration、小 sampleCount 时 ω·dt 可轻易突破稳定界,
         * 轨迹指数发散 (实测 L=0.01m、g=9.8 时 ω=31 rad/s)。故用**子步进**
         * 保证稳定 (输出点数不变, 积分精度提升), 优于"只告警"或"直接拒绝"。
         */
        const phaseAdvance = omegaSmall * dt;
        const subSteps = Math.min(MAX_SUB_STEPS, Math.max(1, Math.ceil(phaseAdvance / MAX_PHASE_ADVANCE)));
        const dtSub = dt / subSteps;
        const stabilityWarnings: string[] = [];
        if (subSteps > 1) {
            stabilityWarnings.push(
                `采样步长与固有角频率不匹配 (ω·dt = ${phaseAdvance.toFixed(2)} > ${MAX_PHASE_ADVANCE}), ` +
                    `已自动细分为 ${subSteps} 个子步以保证积分稳定; 如需提高时间分辨率请增加采样点数`
            );
        }

        // Velocity Verlet (角形式)
        const alpha = (th: number, om: number): number => {
            const dampingTerm = -damping * om;
            return -(g / L) * Math.sin(th) + dampingTerm;
        };

        const trajectory: TrajectoryPoint[] = [];
        let maxTheta = Math.abs(theta);
        let maxOmega = Math.abs(omega);
        const E0 = this.computeEnergy(mass, L, g, theta0Rad, omega, pivot);
        let maxEnergyDrift = 0;

        let a = alpha(theta, omega);
        for (let i = 0; i <= sampleCount; i++) {
            const t = i * dt;
            const sinTheta = Math.sin(theta);
            const cosTheta = Math.cos(theta);
            // 位置 (屏幕坐标: θ=0 时摆球在 pivot 正下方, y 向下为正)
            const x = pivot.x + L * sinTheta;
            const y = pivot.y + L * cosTheta;
            // 速度: dx/dt = L·cosθ·ω, dy/dt = −L·sinθ·ω
            const vx = L * omega * cosTheta;
            const vy = -L * omega * sinTheta;
            const speed = Math.abs(omega) * L;
            // 采样加速度按当前 θ、ω 求值，与积分器保留的上一步角加速度分开。
            const tangentialAcceleration = -g * sinTheta - damping * L * omega;
            const inwardAcceleration = speed * Math.abs(omega);

            // 能量 (零点在最低点 θ=0: 物理高度 h = L − L·cosθ)
            const h = L * (1 - cosTheta);
            const KE = kineticEnergy(mass, speed);
            const PE = mass * g * h;
            const E = KE + PE;
            maxEnergyDrift = Math.max(maxEnergyDrift, Math.abs(E - E0));

            trajectory.push({
                t,
                position: { x, y },
                velocity: { x: vx, y: vy },
                acceleration: {
                    x: tangentialAcceleration * cosTheta - inwardAcceleration * sinTheta,
                    y: -tangentialAcceleration * sinTheta - inwardAcceleration * cosTheta
                },
                kineticEnergy: KE,
                potentialEnergy: PE
            });

            maxTheta = Math.max(maxTheta, Math.abs(theta));
            maxOmega = Math.max(maxOmega, Math.abs(omega));

            if (i < sampleCount) {
                // Velocity Verlet (按需子步进, 保证 ω·dt_sub 落在稳定区间)
                for (let sIdx = 0; sIdx < subSteps; sIdx++) {
                    theta += omega * dtSub + 0.5 * a * dtSub * dtSub;
                    const aNew = alpha(theta, omega);
                    omega += 0.5 * (a + aNew) * dtSub;
                    a = aNew;
                }
            }
        }

        // 关键帧：振幅最大点 (转折点)
        const keyframes: Keyframe[] = [];
        const v0x = (pc.initialOmega ?? 0) * L * Math.cos(theta0Rad);
        const v0y = -(pc.initialOmega ?? 0) * L * Math.sin(theta0Rad);
        keyframes.push({
            label: '释放点',
            t: 0,
            position: trajectory[0]!.position,
            velocity: { x: v0x, y: v0y },
            description: `θ₀=${((theta0Rad * 180) / Math.PI).toFixed(1)}°, L=${L}m, ${pc.initialOmega ? `ω₀=${pc.initialOmega}rad/s` : '由静止释放'}`
        });

        // 检测第一个最低点 (θ 从正变负)
        for (let i = 1; i < trajectory.length; i++) {
            if (trajectory[i]!.velocity.x > 0 && trajectory[i]!.position.x > pivot.x - 0.01) {
                keyframes.push({
                    label: '最低点 (θ=0)',
                    t: trajectory[i]!.t,
                    position: trajectory[i]!.position,
                    velocity: trajectory[i]!.velocity,
                    description: `速度最大 v=${Math.abs(trajectory[i]!.velocity.x).toFixed(2)}m/s, 动能最大势能最小`
                });
                break;
            }
        }

        const last = trajectory[trajectory.length - 1];
        keyframes.push({
            label: '模拟终点',
            t: duration,
            position: last.position,
            velocity: last.velocity,
            description: `完成 ${(duration / Tsmall).toFixed(1)} 个 (小角度) 周期`
        });

        // 图表
        const theta_t: ChartSeries = {
            xLabel: '时间',
            yLabel: '摆角 θ',
            xUnit: 's',
            yUnit: '°',
            points: trajectory.map((p, i) => ({
                x: p.t,
                y: (this.thetaFromPosition(p.position, pivot, L) * 180) / Math.PI
            }))
        };
        const omega_t: ChartSeries = {
            xLabel: '时间',
            yLabel: '角速度 ω',
            xUnit: 's',
            yUnit: 'rad/s',
            points: trajectory.map(p => {
                const th = this.thetaFromPosition(p.position, pivot, L);
                // 角速度 ω = (cosθ·vx − sinθ·vy) / L  (切向分量 / 臂长)
                const omega = (p.velocity.x * Math.cos(th) - p.velocity.y * Math.sin(th)) / L;
                return { x: p.t, y: omega };
            })
        };
        const ke_t: ChartSeries = {
            xLabel: '时间',
            yLabel: '动能',
            xUnit: 's',
            yUnit: 'J',
            points: trajectory.map(p => ({ x: p.t, y: p.kineticEnergy ?? 0 }))
        };
        const pe_t: ChartSeries = {
            xLabel: '时间',
            yLabel: '势能',
            xUnit: 's',
            yUnit: 'J',
            points: trajectory.map(p => ({ x: p.t, y: p.potentialEnergy ?? 0 }))
        };
        const energy_t: ChartSeries = {
            xLabel: '时间',
            yLabel: '机械能',
            xUnit: 's',
            yUnit: 'J',
            points: trajectory.map(p => ({ x: p.t, y: (p.kineticEnergy ?? 0) + (p.potentialEnergy ?? 0) }))
        };

        // 能量容差：1% 相对误差 + 绝对下限 (Symplectic Verlet 典型精度)
        const tol = 0.01 * Math.abs(E0) + 1e-6;
        const conservedQuantities: ConservedQuantity[] =
            damping === 0
                ? [
                      {
                          name: '机械能',
                          law: '机械能守恒 (无阻尼)',
                          initialValue: E0,
                          finalValue: this.computeEnergy(
                              mass,
                              L,
                              g,
                              this.thetaFromPosition(last.position, pivot, L),
                              (last.velocity.x * Math.cos(this.thetaFromPosition(last.position, pivot, L)) -
                                  last.velocity.y * Math.sin(this.thetaFromPosition(last.position, pivot, L))) /
                                  L,
                              pivot
                          ),
                          maxDeviation: maxEnergyDrift,
                          tolerance: tol,
                          conserved: maxEnergyDrift < tol
                      }
                  ]
                : [];

        // 汇总告警: 数值稳定性子步提示 + 场景一致性提示
        const allWarnings: string[] = [...stabilityWarnings];
        if (pivotWarning) allWarnings.push(pivotWarning);

        const deg0 = (theta0Rad * 180) / Math.PI;
        const steps: ExplanationStep[] = [
            {
                order: 1,
                description: '小角度周期公式',
                formula: 'T = 2π√(L/g)',
                calculation: `T = 2π√(${L}/${g}) = ${Tsmall.toFixed(3)} s`
            },
            {
                order: 2,
                description: '角频率',
                formula: 'ω = √(g/L)',
                calculation: `ω = √(${g}/${L}) = ${omegaSmall.toFixed(3)} rad/s`
            },
            {
                order: 3,
                description: '最大回复力 (小角度)',
                formula: 'F_max = mg·sinθ₀',
                calculation: `F_max = ${mass}×${g}×sin${deg0}° = ${(mass * g * Math.sin(theta0Rad)).toFixed(2)} N`
            },
            {
                order: 4,
                description: '能量转换',
                formula: 'E = ½mv² + mgh = const',
                result: damping > 0 ? '阻尼消耗能量，振幅递减' : '无阻尼: 机械能守恒'
            }
        ];

        return {
            meta: this.makeMeta('numerical'),
            trajectories: [trajectory],
            keyframes,
            charts: { theta_t, omega_t, ke_t, pe_t, energy_t },
            diagnostics: {
                conservedQuantities,
                maxValues: {
                    periodSmall: Tsmall,
                    omegaSmall,
                    maxThetaDeg: (maxTheta * 180) / Math.PI,
                    maxOmega
                },
                rangeCheck: { withinRange: allWarnings.length === 0, warnings: allWarnings }
            },
            explanation: {
                summary: `单摆: L=${L}m, g=${g}m/s², θ₀=${deg0.toFixed(1)}°, T(小角度)=${Tsmall.toFixed(2)}s, f=${(1 / Tsmall).toFixed(3)}Hz`,
                steps,
                formulas: [
                    {
                        name: '周期公式',
                        formula: 'T = 2π√(L/g)',
                        variables: {
                            L: { value: L, unit: 'm' },
                            g: { value: g, unit: 'm/s²' },
                            T: { value: Tsmall, unit: 's' }
                        }
                    },
                    {
                        name: '回复力',
                        formula: 'F = −mg·sinθ ≈ −mgθ (小角度)',
                        variables: { m: { value: mass, unit: 'kg' }, g: { value: g, unit: 'm/s²' } }
                    },
                    { name: '能量', formula: 'E = ½mv² + mgh = const', variables: {} }
                ]
            },
            errors: [],
            warnings: allWarnings
        };
    }

    private computeEnergy(
        m: number,
        L: number,
        g: number,
        theta: number,
        omega: number,
        _pivot: { x: number; y: number }
    ): number {
        const h = L * (1 - Math.cos(theta)); // 相对最低点的高度
        return 0.5 * m * (omega * L) * (omega * L) + m * g * h;
    }

    private thetaFromPosition(pos: { x: number; y: number }, pivot: { x: number; y: number }, L: number): number {
        const dx = pos.x - pivot.x;
        const dy = pos.y - pivot.y;
        return Math.atan2(dx, dy); // θ = 0 means dx=0, dy=L → sinθ=0, cosθ=1
    }
}
