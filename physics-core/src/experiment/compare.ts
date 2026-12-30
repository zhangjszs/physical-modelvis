import type { SolverKind } from '../types/solver.js';
import { SolverUnavailableError } from '../errors/index.js';
import type { ExperimentSimulation } from './types.js';
import type { FreeLabConfig } from './free-lab/config.js';
import { normalizeFreeLabConfig } from './free-lab/config.js';
import { FREE_LAB_MODEL } from './free-lab/model.js';
import { freeLabAvailability, runFreeLab } from './free-lab/simulation.js';
import { solveAnalytical } from './free-lab/analytical.js';

/**
 * WP07 增量 2 — 切换求解器的误差对比 API
 *
 * 用途：同一份实验配置、同一输出节拍，分别用 `euler` / `rk4` 求解，与**独立**参考解
 * 逐点比较，给出误差量级、误差排序与实测收敛阶。这是"同一实验切换 solver"的
 * 可证伪形式：如果某个算法的误差不随 substeps 下降，说明实现或事件处理有问题。
 *
 * 参考解的独立性（硬约束）：
 *   - 参考解**只能是解析闭式解**（`analytical` 分支），由 `solveAnalytical` 独立算出；
 *   - 解析解不可用时**直接抛 `SolverUnavailableError`**，绝不退化成"用 RK4 加密当参考"
 *     —— 否则"被测算法 vs 参考算法"会共享同一个右端函数，误差对比变成自证。
 */

export interface SolverComparisonOptions {
    /** 参与对比的算法族（默认 `['euler', 'rk4']`；`analytical` 是参考解，不应重复列入） */
    readonly solvers?: readonly SolverKind[];
    /** 参与对比的子步数（默认 `[1, 2, 4, 8, 16]`，必须为正整数且严格递增） */
    readonly substeps?: readonly number[];
    /** 固定时间戳，便于证据日志逐字节复现 */
    readonly timestamp?: string;
}

/** 单个（算法, 子步数）组合的误差指标 */
export interface SolverErrorCase {
    readonly solver: SolverKind;
    readonly substeps: number;
    /** 内部步长 h = dt/substeps (s) */
    readonly stepSize: number;
    /** 各体各采样点位置误差的最大值 (m) */
    readonly maxPositionError: number;
    /** 位置误差的均方根 (m) */
    readonly rmsPositionError: number;
    /** 末点位置误差的最大值（跨体）(m) */
    readonly finalPositionError: number;
    /** 速率误差最大值 (m/s) */
    readonly maxSpeedError: number;
    /** 与参考解相比的机械能误差最大值 (J) */
    readonly maxEnergyError: number;
    /** 相对上一档 substeps 的实测收敛阶 log₂(e_prev/e_cur)；首档为 null */
    readonly observedOrder: number | null;
}

export interface SolverComparison {
    readonly reference: {
        readonly solver: 'analytical';
        readonly branch: string;
        readonly description: string;
        readonly configHash: string;
    };
    readonly cases: readonly SolverErrorCase[];
    /** 最粗一档 substeps 下的误差排序（rank 1 = 误差最小） */
    readonly ranking: readonly {
        readonly solver: SolverKind;
        readonly maxPositionError: number;
        readonly rank: number;
    }[];
    /** 每个算法的收敛序列（substeps 与 observedOrder 一一对应） */
    readonly convergence: readonly {
        readonly solver: SolverKind;
        readonly substeps: readonly number[];
        readonly observedOrders: readonly (number | null)[];
    }[];
    readonly notes: readonly string[];
}

const DEFAULT_SOLVERS: readonly SolverKind[] = ['euler', 'rk4'];
const DEFAULT_SUBSTEPS: readonly number[] = [1, 2, 4, 8, 16];

interface SamplePoint {
    readonly position: { readonly x: number; readonly y: number };
    readonly velocity: { readonly x: number; readonly y: number };
}

/** 逐体逐点采样（时间栅格与参考解一致，故可按下标对齐） */
function samplesOf(simulation: ExperimentSimulation): readonly (readonly SamplePoint[])[] {
    return simulation.tracks.map(track =>
        track.points.map(point => ({ position: point.position, velocity: point.velocity }))
    );
}

/** 总机械能序列（与轨迹点里逐体能量之和同源） */
function energiesOf(simulation: ExperimentSimulation): number[] {
    const count = simulation.tracks[0].points.length;
    return Array.from({ length: count }, (_, index) =>
        simulation.tracks.reduce(
            (sum, track) => sum + (track.points[index].kineticEnergy ?? 0) + (track.points[index].potentialEnergy ?? 0),
            0
        )
    );
}

function errorAgainst(reference: ExperimentSimulation, candidate: ExperimentSimulation) {
    const referenceSamples = samplesOf(reference);
    const candidateSamples = samplesOf(candidate);
    const bodyCount = Math.min(referenceSamples.length, candidateSamples.length);

    let maxPosition = 0;
    let sumSquarePosition = 0;
    let count = 0;
    let maxSpeed = 0;
    let finalPosition = 0;

    for (let body = 0; body < bodyCount; body++) {
        const referenceBody = referenceSamples[body];
        const candidateBody = candidateSamples[body];
        const points = Math.min(referenceBody.length, candidateBody.length);
        for (let i = 0; i < points; i++) {
            const dx = candidateBody[i].position.x - referenceBody[i].position.x;
            const dy = candidateBody[i].position.y - referenceBody[i].position.y;
            const distance = Math.hypot(dx, dy);
            maxPosition = Math.max(maxPosition, distance);
            sumSquarePosition += distance * distance;
            count += 1;
            maxSpeed = Math.max(
                maxSpeed,
                Math.abs(
                    Math.hypot(candidateBody[i].velocity.x, candidateBody[i].velocity.y) -
                        Math.hypot(referenceBody[i].velocity.x, referenceBody[i].velocity.y)
                )
            );
            if (i === points - 1) finalPosition = Math.max(finalPosition, distance);
        }
    }

    const referenceEnergy = energiesOf(reference);
    const candidateEnergy = energiesOf(candidate);
    let maxEnergy = 0;
    const energyPoints = Math.min(referenceEnergy.length, candidateEnergy.length);
    for (let i = 0; i < energyPoints; i++) {
        maxEnergy = Math.max(maxEnergy, Math.abs(candidateEnergy[i] - referenceEnergy[i]));
    }

    return {
        maxPositionError: maxPosition,
        rmsPositionError: count > 0 ? Math.sqrt(sumSquarePosition / count) : 0,
        finalPositionError: finalPosition,
        maxSpeedError: maxSpeed,
        maxEnergyError: maxEnergy
    };
}

/**
 * 同一实验配置下比较多个算法的精度。
 *
 * 抛错口径：
 *   - 配置不满足解析条件 → `SolverUnavailableError`（没有独立参考解，拒绝自证）；
 *   - 请求了未接入的算法 → `SolverUnavailableError`（理由来自能力判定）。
 */
export function compareSolvers(configInput: FreeLabConfig, options: SolverComparisonOptions = {}): SolverComparison {
    const config = normalizeFreeLabConfig(configInput);
    const solvers = options.solvers ?? DEFAULT_SOLVERS;
    const substepsList = options.substeps ?? DEFAULT_SUBSTEPS;

    if (substepsList.length === 0 || substepsList.some(s => !Number.isInteger(s) || s < 1)) {
        throw new RangeError('substeps 列表必须是非空的正整数数组');
    }
    for (let i = 1; i < substepsList.length; i++) {
        if (substepsList[i] <= substepsList[i - 1]) throw new RangeError('substeps 列表必须严格递增');
    }

    const analyticalAvailability = freeLabAvailability(config, 'analytical');
    if (!analyticalAvailability.available) {
        throw new SolverUnavailableError(
            FREE_LAB_MODEL.modelId,
            'analytical',
            `无法提供独立参考解（${analyticalAvailability.reason ?? '配置不满足解析条件'}）；拒绝用被测数值解自证误差`
        );
    }
    const outcome = solveAnalytical(config);
    if (!outcome.ok) {
        throw new SolverUnavailableError(FREE_LAB_MODEL.modelId, 'analytical', outcome.reason);
    }

    const reference = runFreeLab(config, { solver: 'analytical', timestamp: options.timestamp });
    const referenceEnergyAtZero = energiesOf(reference)[0];
    const notes: string[] = [
        `参考解为解析闭式解（分支 ${outcome.branch}），与被测算法不共享右端函数`,
        `误差按 ${reference.tracks[0].points.length} 个输出采样点逐点计算（含首/末点），位置误差为欧氏距离`,
        'observedOrder = log₂(e_prev/e_cur)：接近 1 说明一阶，接近 4 说明四阶'
    ];
    if (referenceEnergyAtZero !== 0) {
        notes.push(`参考解初始机械能 ${referenceEnergyAtZero.toExponential(6)} J（能量误差为该值的绝对偏差）`);
    }

    const cases: SolverErrorCase[] = [];
    for (const solver of solvers) {
        if (solver === 'analytical') continue;
        const availability = freeLabAvailability(config, solver);
        if (!availability.available) {
            throw new SolverUnavailableError(FREE_LAB_MODEL.modelId, solver, availability.reason ?? '不可用');
        }
        const perSolver: number[] = [];
        for (const substeps of substepsList) {
            const candidate = runFreeLab(config, { solver, substeps, timestamp: options.timestamp });
            const errors = errorAgainst(reference, candidate);
            const order =
                perSolver.length === 0
                    ? null
                    : errors.maxPositionError > 0 && perSolver[perSolver.length - 1] > 0
                      ? Math.log2(perSolver[perSolver.length - 1] / errors.maxPositionError)
                      : null;
            perSolver.push(errors.maxPositionError);
            cases.push({
                solver,
                substeps,
                stepSize: reference.meta.dt / substeps,
                ...errors,
                observedOrder: order
            });
        }
    }

    const coarsest = substepsList[0];
    const ranking = cases
        .filter(item => item.substeps === coarsest)
        .sort((a, b) => a.maxPositionError - b.maxPositionError)
        .map((item, index) => ({
            solver: item.solver,
            maxPositionError: item.maxPositionError,
            rank: index + 1
        }));

    const convergence = solvers
        .filter(solver => solver !== 'analytical')
        .map(solver => ({
            solver,
            substeps: substepsList,
            observedOrders: cases.filter(item => item.solver === solver).map(item => item.observedOrder)
        }));

    return {
        reference: {
            solver: 'analytical',
            branch: outcome.branch,
            description: outcome.description,
            configHash: reference.meta.configHash
        },
        cases,
        ranking,
        convergence,
        notes
    };
}
