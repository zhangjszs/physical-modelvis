import type { ChartSeries, ModelCharts, SimulationResult } from 'physics-core';
import { getFrame } from '../utils/frameUtils';
import type { Channel, PendulumSource, PendulumVector } from './pendulumProvider';

const missing = { kind: 'missing' } as const;

function finiteVector(x: number, y: number): Channel<PendulumVector> {
    return Number.isFinite(x) && Number.isFinite(y)
        ? { kind: 'value', value: { x: x === 0 ? 0 : x, y: y === 0 ? 0 : y } }
        : missing;
}

function strictlyIncreasing<T>(points: readonly T[], timeOf: (point: T) => number): boolean {
    return points.every((point, i) => {
        const time = timeOf(point);
        return Number.isFinite(time) && (i === 0 || time > timeOf(points[i - 1]!));
    });
}

function angleReader(chart: ChartSeries | undefined, maxGapS: number): (timeS: number) => Channel<number> {
    if (!chart || chart.points.length === 0) return () => missing;
    if (chart.xUnit !== 's' || chart.yUnit !== '°') return () => ({ kind: 'unknown-unit' });
    if (!strictlyIncreasing(chart.points, point => point.x)) return () => missing;

    const points = chart.points.map(point => ({ x: point.x, y: point.y }));
    const asRadians = (degrees: number): Channel<number> =>
        Number.isFinite(degrees) ? { kind: 'value', value: (degrees * Math.PI) / 180 } : missing;
    return timeS => {
        let lo = 0;
        let hi = points.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (points[mid]!.x < timeS) lo = mid + 1;
            else hi = mid;
        }
        const right = points[lo];
        if (right?.x === timeS) return asRadians(right.y);
        const left = points[lo - 1];
        if (!left || !right || right.x - left.x > maxGapS) return missing;
        // v1 不跨 ±π 切点，也不跨非有限测量。
        if (Math.abs(right.y - left.y) >= 180) return missing;
        return asRadians(left.y + ((timeS - left.x) / (right.x - left.x)) * (right.y - left.y));
    };
}

/** 保存当前摆球的最小轨道快照，不保留渲染器或共享可变样本。 */
export function createPhysicsPendulumSource(
    result: SimulationResult,
    pivot: PendulumVector = { x: 0, y: 0 }
): PendulumSource | null {
    if (result.meta?.model !== 'simple-pendulum') return null;
    const { x: pivotX, y: pivotY } = pivot;
    const trajectory = result.trajectories[0];
    const first = trajectory?.[0];
    const last = trajectory?.at(-1);
    if (!first || !last || !strictlyIncreasing(trajectory, point => point.t)) return null;
    if (!Number.isFinite(pivotX) || !Number.isFinite(pivotY)) return null;

    // 原生单摆角度与轨道同为固定采样率；间隔达到一个漏样时不连线。
    const maxGapS = trajectory.length === 1 ? 0 : (1.5 * (last.t - first.t)) / (trajectory.length - 1);
    // 已按 model 收窄；只导入类型，不让工作台入口提前加载求解器。
    const charts = result.charts as ModelCharts<'simple-pendulum'> | undefined;
    const readAngle = angleReader(charts?.theta_t, maxGapS);
    const snapshot: SimulationResult = {
        meta: result.meta,
        diagnostics: result.diagnostics,
        explanation: { summary: '', steps: [], formulas: [] },
        keyframes: [],
        charts: {},
        errors: [],
        warnings: [],
        trajectories: [
            trajectory.map(point => ({
                t: point.t,
                position: { ...point.position },
                velocity: { ...point.velocity }
            }))
        ]
    };

    return {
        windowS: [first.t, last.t],
        readChannels(timeS) {
            const frame = getFrame(snapshot, timeS);
            return {
                position: frame ? finiteVector(frame.position.x - pivotX, pivotY - frame.position.y) : missing,
                velocity: frame ? finiteVector(frame.velocity.x, -frame.velocity.y) : missing,
                angle: readAngle(timeS)
            };
        }
    };
}
