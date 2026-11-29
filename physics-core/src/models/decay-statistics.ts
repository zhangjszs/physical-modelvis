import { PhysicsModelBase } from './base.js';
import type { PhysicsProblem } from '../types/problem.js';
import type { SimulationResult, TrajectoryPoint, ChartSeries } from '../types/result.js';
import type { ParameterSpec } from '../types/common.js';
import { maxOf } from '../math/reduce.js';

/**
 * 衰变统计规律模型 — 选必三 第五章 (泊松→高斯, σ≈√N̄)
 */
export class DecayStatisticsModel extends PhysicsModelBase {
    readonly name = '衰变统计规律';
    readonly version = '1.0.0';
    readonly description = '泊松分布(小N)→高斯分布(大N), σ≈√N̄';
    readonly modelType = 'decay-statistics' as const;
    readonly assumptions = ['独立性', '恒定概率', '大量样本'];
    readonly applicableRange = 'N̄: 1-1000; nTrials: 100-10000';
    readonly errorSources = ['探测器效率', '本底噪声'];
    readonly requiredParameters: ParameterSpec[] = [
        { name: 'meanCount', unit: '', description: '平均计数 N̄', required: true, min: 1, max: 1000 },
        { name: 'nTrials', unit: '', description: '试验次数', required: true, min: 10, max: 10000 }
    ];

    solve(problem: PhysicsProblem): SimulationResult {
        this.throwIfInvalid(problem);
        const c = problem.constraints?.decayStatistics;
        if (!c) throw new Error('decay-statistics 需要 decayStatistics 约束');
        const lambda = c.meanCount;
        const nTrials = Math.trunc(c.nTrials);
        let seed = 42;
        const uniform = () => {
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
            return (seed + 0.5) / 2 ** 32;
        };

        // 独立泊松变量之和仍服从泊松分布。拆分后每段 λ ≤ 32，避免概率乘积下溢。
        const chunkCount = Math.ceil(lambda / 32);
        const threshold = Math.exp(-lambda / chunkCount);
        const histogram = Array<number>(Math.ceil(lambda * 2) + 1).fill(0);
        let sum = 0;
        let squaredSum = 0;
        for (let i = 0; i < nTrials; i++) {
            let count = 0;
            for (let chunk = 0; chunk < chunkCount; chunk++) {
                let product = uniform();
                while (product > threshold) {
                    count++;
                    product *= uniform();
                }
            }
            // 小 λ 的尾部可能超出 2λ，继续保留每个实际采样值。
            while (histogram.length <= count) histogram.push(0);
            histogram[count]++;
            sum += count;
            squaredSum += count ** 2;
        }
        const sampleMean = sum / nTrials;
        const sampleStd = Math.sqrt(Math.max(0, squaredSum / nTrials - sampleMean ** 2));

        const x_t: ChartSeries = { xLabel: 'N (计数)', yLabel: '频数', xUnit: '', yUnit: '', points: [] };
        const y_t: ChartSeries = { xLabel: 'N', yLabel: '高斯拟合', xUnit: '', yUnit: '', points: [] };
        const trajectory: TrajectoryPoint[] = [];
        const sigma = Math.sqrt(lambda);

        for (let n = 0; n < histogram.length; n++) {
            x_t.points.push({ x: n, y: histogram[n] ?? 0 });
            const gauss =
                nTrials * (1 / (sigma * Math.sqrt(2 * Math.PI))) * Math.exp(-((n - lambda) ** 2) / (2 * sigma * sigma));
            y_t.points.push({ x: n, y: gauss });
            if (n < 50)
                trajectory.push({ t: n * 0.01, position: { x: n, y: histogram[n] ?? 0 }, velocity: { x: 0, y: 0 } });
        }

        return {
            meta: this.makeMeta('numerical'),
            trajectories: [trajectory],
            keyframes: [
                {
                    label: '均值',
                    t: 0,
                    position: { x: lambda, y: histogram[Math.round(lambda)] ?? 0 },
                    velocity: { x: 0, y: 0 },
                    description: `N̄=${lambda}, σ=${sigma.toFixed(2)}`
                }
            ],
            charts: { x_t, y_t },
            diagnostics: {
                conservedQuantities: [],
                maxValues: { lambda, sigma, maxBin: maxOf(histogram), nTrials, sampleMean, sampleStd },
                rangeCheck: { withinRange: true, warnings: [] }
            },
            explanation: {
                summary: `衰变统计: N̄=${lambda}, σ=${sigma.toFixed(2)}, n=${nTrials}次`,
                steps: [
                    { order: 1, description: '泊松分布', formula: 'P(N) = λ^N·e^(-λ)/N!', result: `λ=${lambda}` },
                    { order: 2, description: '标准差', formula: 'σ = √λ', result: `σ = ${sigma.toFixed(2)}` }
                ],
                formulas: [
                    {
                        name: '泊松',
                        formula: 'P(N)=λ^N·e^(-λ)/N!',
                        variables: { lambda: { value: lambda, unit: '' }, sigma: { value: sigma, unit: '' } }
                    }
                ]
            },
            errors: [],
            warnings: []
        };
    }
}
