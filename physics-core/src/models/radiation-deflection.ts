import { PhysicsModelBase } from './base.js';
import { PHYSICS_CONSTANTS } from '../units/constants.js';
import type { PhysicsProblem } from '../types/problem.js';
import type { SimulationResult, TrajectoryPoint, ChartSeries } from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';

/**
 * 放射线磁场偏转模型 — 选必三 第五章
 * α: 带正电, 偏转半径大; β: 带负电, 偏转半径小; γ: 不带电, 不偏转
 */
export class RadiationDeflectionModel extends PhysicsModelBase {
    readonly name = '放射线磁场偏转';
    readonly version = '1.0.0';
    readonly description = 'α/β/γ 在匀强磁场中的偏转轨迹对比';
    readonly modelType = 'radiation-deflection' as const;
    readonly assumptions = ['匀强磁场垂直于运动平面', '粒子沿 +x 入射，y 轴向下', '按相对论能量动量关系计算'];
    readonly applicableRange = 'B: 0.01-5 T; E: 0.1-20 MeV';
    readonly errorSources = ['忽略辐射损失、磁场不均匀及粒子与介质的相互作用'];
    readonly requiredParameters: ParameterSpec[] = [
        { name: 'Bfield', unit: 'T', description: '磁感应强度', required: true, min: 0.001, max: 10 },
        { name: 'particleEnergy', unit: 'MeV', description: '粒子动能', required: true, min: 0.01, max: 50 }
    ];

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);
        const c = problem.constraints?.radiationDeflection;
        if (!c) throw new Error('radiation-deflection 需要 radiationDeflection 约束');
        const B = c.Bfield,
            E_MeV = c.particleEnergy,
            type = c.particleType;
        const e = PHYSICS_CONSTANTS.e.value;
        const lightSpeed = PHYSICS_CONSTANTS.c.value;
        const alphaMass = 4 * PHYSICS_CONSTANTS.atomicMassUnit.value;
        const mass = type === 'alpha' ? alphaMass : type === 'beta' ? PHYSICS_CONSTANTS.electronMass.value : 0;
        const charge = type === 'alpha' ? 2 * e : type === 'beta' ? -e : 0;
        const label = type === 'alpha' ? 'α' : type === 'beta' ? 'β' : 'γ';
        const energy = E_MeV * e * 1e6;
        const momentum = (restMass: number) =>
            Math.sqrt(energy * (energy + 2 * restMass * lightSpeed ** 2)) / lightSpeed;
        const p = momentum(mass);
        const v = mass === 0 ? lightSpeed : (p * lightSpeed ** 2) / (energy + mass * lightSpeed ** 2);
        const r = charge === 0 ? 0 : p / (Math.abs(charge) * B);
        const alphaRadius = momentum(alphaMass) / (2 * e * B);

        const x_t: ChartSeries = { xLabel: 'x (m)', yLabel: 'y (m)', xUnit: 'm', yUnit: 'm', points: [] };
        const y_t: ChartSeries = { xLabel: 'x (m)', yLabel: 'y (m)', xUnit: 'm', yUnit: 'm', points: [] };
        const trajectory: TrajectoryPoint[] = [];

        // t 为实验演示时钟。轨迹只显示第一个四分之一圆，速度保存实际的切向速度。
        const samples = charge === 0 ? 20 : 50;
        for (let i = 0; i <= samples; i++) {
            const fraction = i / samples;
            const angle = (fraction * Math.PI) / 2;
            const sign = Math.sign(charge);
            const x = charge === 0 ? 2 * fraction : r * Math.sin(angle);
            const y = sign * r * (1 - Math.cos(angle));
            const velocity = charge === 0 ? { x: v, y: 0 } : { x: v * Math.cos(angle), y: sign * v * Math.sin(angle) };
            x_t.points.push({ x, y });
            trajectory.push({ t: i * 0.01, position: { x, y }, velocity });
        }

        return {
            meta: this.makeMeta('analytical'),
            trajectories: [trajectory],
            keyframes: [
                {
                    label: '入射',
                    t: 0,
                    position: { x: 0, y: 0 },
                    velocity: { x: v, y: 0 },
                    description: `${label} 粒子, E=${E_MeV}MeV, B=${B}T`
                }
            ],
            charts: { x_t, y_t },
            diagnostics: {
                conservedQuantities: [],
                maxValues: {
                    B,
                    E_MeV,
                    v,
                    r,
                    p,
                    alphaRadius,
                    particleTypeFlag: type === 'alpha' ? 0 : type === 'beta' ? 1 : 2
                },
                rangeCheck: { withinRange: true, warnings: [] }
            },
            explanation: {
                summary: `${label} 射线: E=${E_MeV}MeV, B=${B}T, ${charge === 0 ? '直线传播' : `r=${r.toPrecision(4)} m`}`,
                steps: [
                    {
                        order: 1,
                        description: '洛伦兹力',
                        formula: '|q|vB = pv/r',
                        result: charge === 0 ? 'γ 不带电，沿直线传播' : `r = p/(|q|B) = ${r.toPrecision(4)} m`
                    },
                    { order: 2, description: '三种射线对比', result: 'α 偏转半径 > β; γ 不偏转' }
                ],
                formulas: [
                    {
                        name: '回旋半径',
                        formula: 'r = p/(|q|B)（带电粒子）',
                        variables: {
                            p: { value: p, unit: 'kg·m/s' },
                            v: { value: v, unit: 'm/s' },
                            r: { value: r, unit: 'm' }
                        }
                    }
                ]
            },
            errors: [],
            warnings: []
        };
    }
}
