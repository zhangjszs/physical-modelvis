import { PhysicsModelBase } from './base.js';
import type { PhysicsProblem } from '../types/problem.js';
import type { SimulationResult, TrajectoryPoint, ChartSeries } from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';

// CAPRICE98: Boezio et al., Phys. Rev. D 67, 072003 (2003), doi:10.1103/PhysRevD.67.072003.
// 高度与总垂直通量取 Telescope: Earth 图 4.14(b) 的约数（图中对 CAPRICE98 动量谱积分）。
// https://inspirehep.net/files/e55b79098ac034f09e47b5c2c0f5db96#page=73
// 海平面采用拟合外推值 1，测点间线性插值；图的 35.4 km 锚点用于描述演示上限 30 km。
const ALTITUDE_FLUX: ReadonlyArray<readonly [meters: number, flux: number]> = [
    [0, 1],
    [3200, 2.4],
    [6300, 4.6],
    [9100, 7.1],
    [13100, 8.0],
    [14300, 8.5],
    [16000, 7.0],
    [20900, 6.6],
    [25600, 5.8],
    [35400, 4.8]
];
const FLUX_UNIT = 'cm⁻²·min⁻¹';

function verticalMuonFlux(altitude: number): number {
    for (let i = 1; i < ALTITUDE_FLUX.length; i++) {
        const [height, flux] = ALTITUDE_FLUX[i];
        if (altitude <= height) {
            const [previousHeight, previousFlux] = ALTITUDE_FLUX[i - 1];
            return previousFlux + ((flux - previousFlux) * (altitude - previousHeight)) / (height - previousHeight);
        }
    }
    return ALTITUDE_FLUX[ALTITUDE_FLUX.length - 1][1];
}

/**
 * 宇宙射线模型 — 选必三 第五章 (μ 子计数率 vs 高度/屏蔽)
 */
export class CosmicRayModel extends PhysicsModelBase {
    readonly name = '宇宙射线';
    readonly version = '1.0.0';
    readonly description = 'μ 子计数率 vs 海拔高度 / 屏蔽材料';
    readonly modelType = 'cosmic-ray' as const;
    readonly assumptions = ['近垂直的大气 μ⁺ 与 μ⁻ 通量，海平面取约 1 cm⁻²·min⁻¹', '屏蔽采用演示用指数透射系数'];
    readonly applicableRange = 'h: 0-30000 m; thickness: 0-200 cm';
    readonly errorSources = ['太阳活动', '气象变化'];
    readonly requiredParameters: ParameterSpec[] = [
        { name: 'altitude', unit: 'm', description: '海拔高度', required: true, min: 0, max: 40000 }
    ];

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);
        const c = problem.constraints?.cosmicRay;
        if (!c) throw new Error('cosmic-ray 需要 cosmicRay 约束');
        const h = c.altitude,
            mode = c.shieldingMode,
            thick = c.shieldThickness ?? 50;

        const rateAtAlt = verticalMuonFlux(h);

        // 有效衰减系数 (cm⁻¹)，维持空气、铅和水原有的演示透射关系。
        const mu = mode === 'lead' ? 0.12 : mode === 'water' ? 0.01 : 0.005;
        const transmission = Math.exp(-mu * thick);
        const rateShielded = rateAtAlt * transmission;

        const x_t: ChartSeries = {
            xLabel: '海拔 (m)',
            yLabel: '垂直 μ 子通量',
            xUnit: 'm',
            yUnit: FLUX_UNIT,
            points: []
        };
        const y_t: ChartSeries = { xLabel: '屏蔽厚度 (cm)', yLabel: '透射率', xUnit: 'cm', yUnit: '', points: [] };
        const trajectory: TrajectoryPoint[] = [];

        const heights = new Set(Array.from({ length: 31 }, (_, i) => i * 1000));
        for (const [height] of ALTITUDE_FLUX) if (height < 30000) heights.add(height);
        for (const height of [...heights].sort((a, b) => a - b)) {
            x_t.points.push({ x: height, y: verticalMuonFlux(height) });
        }
        for (let ti = 0; ti <= 200; ti += 5) {
            const trans = Math.exp(-mu * ti);
            y_t.points.push({ x: ti, y: parseFloat(trans.toFixed(4)) });
            if (ti < 50) trajectory.push({ t: ti * 0.01, position: { x: ti, y: trans }, velocity: { x: 0, y: 0 } });
        }

        return {
            meta: this.makeMeta('analytical'),
            trajectories: [trajectory],
            keyframes: [
                {
                    label: '当前',
                    t: 0,
                    position: { x: h, y: rateAtAlt },
                    velocity: { x: 0, y: 0 },
                    description: `海拔 ${h} m，垂直 μ 子通量 ${rateAtAlt.toFixed(2)} ${FLUX_UNIT}`
                }
            ],
            charts: { x_t, y_t },
            diagnostics: {
                conservedQuantities: [],
                maxValues: { h, rateAtAlt, rateShielded, mu, transmission },
                rangeCheck: { withinRange: true, warnings: [] }
            },
            explanation: {
                summary: `海拔 ${h} m，μ 子通量 ${rateAtAlt.toFixed(2)} ${FLUX_UNIT}；屏蔽 (${thick} cm) 后 ${rateShielded.toFixed(2)} ${FLUX_UNIT}`,
                steps: [
                    {
                        order: 1,
                        description: 'CAPRICE98 大气 μ 子通量随高度变化',
                        formula: '相邻高度的通量作线性插值',
                        result: '取近垂直 μ⁺ 与 μ⁻ 总通量，海平面约 1 cm⁻²·min⁻¹'
                    },
                    { order: 2, description: '屏蔽衰减', formula: 'I = I0·exp(-μx)', result: `μ=${mu} cm⁻¹` }
                ],
                formulas: [
                    { name: '指数衰减', formula: 'I = I0·exp(-μx)', variables: { mu: { value: mu, unit: 'cm⁻¹' } } }
                ]
            },
            errors: [],
            warnings: []
        };
    }
}
