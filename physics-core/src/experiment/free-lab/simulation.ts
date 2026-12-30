import type { ChartSeries, SimulationResult, TrajectoryPoint } from '../../types/result.js';
import type { Vector2D } from '../../types/common.js';
import type { SolverKind } from '../../types/solver.js';
import type {
    ExperimentConservedQuantity,
    ExperimentDiagnostics,
    ExperimentEvent,
    ExperimentSimulation,
    ExperimentTrack,
    SolverAvailability,
    SolverRunRequest
} from '../types.js';
import { EXPERIMENT_CONTRACT_VERSION } from '../types.js';
import { SolverUnavailableError } from '../../errors/index.js';
import { freeLabConfigHash, freeLabVec, isDissipative, normalizeFreeLabConfig, timeGrid } from './config.js';
import type { FreeLabConfig } from './config.js';
import { FREE_LAB_MODEL } from './model.js';
import { solveAnalytical } from './analytical.js';
import { solveFreeLabNumerical } from './numerical.js';

/**
 * WP07 增量 2 — 自由实验台的 SimulationResult 层 + 求解入口
 *
 * 三层职责在这里汇合（且只在这里汇合）：
 *   1. 算法可用性（`freeLabAvailability`）→ 上层决定抛不抛 `SolverUnavailableError`；
 *   2. 求解（解析 / Euler / RK4）→ 得到逐体轨迹与事件；
 *   3. 装配（图表 / 守恒量诊断 / meta）→ `ExperimentSimulation`。
 *
 * 与既有 `SimulationResult` 的关系：**只投影不改写**。`toSimulationResultParts`
 * 把 `tracks` 摊成 `TrajectoryPoint[][]`、把图表映射成 `Partial<SimulationResult['charts']>`、
 * 把算法族映射成 `meta.solver` 的二元标签。`meta.model` 有意不伪造 —— 自由实验台
 * 不是 `ModelType`，硬塞会改动既有契约（见 types.ts 顶部说明）。
 */

/** 自由实验台接入的算法族（其余一律不可用，理由见 {@link freeLabAvailability}） */
export const FREE_LAB_SOLVER_KINDS: readonly SolverKind[] = ['analytical', 'euler', 'rk4'];

/** 本实验台产出的图表键（⊆ 既有 `ChartKey` 词汇，便于后续接渲染层） */
export const FREE_LAB_CHART_KEYS = [
    'x_t',
    'y_t',
    'v_t',
    'a_t',
    'energy_t',
    'ke_t',
    'pe_t',
    'p_t',
    'v1_t',
    'v2_t'
] as const;

/**
 * 自由实验台图表集合。
 *
 * 用 `type`（而非 `interface`）声明，才能作为 `Record<string, ChartSeries>` 赋值给
 * `ExperimentSimulation.charts`，同时保持每个键的精确类型以便直接映射进
 * `Partial<SimulationResult['charts']>` —— 两处都不需要类型断言。
 */
export type FreeLabCharts = {
    readonly x_t?: ChartSeries;
    readonly y_t?: ChartSeries;
    readonly v_t?: ChartSeries;
    readonly a_t?: ChartSeries;
    readonly energy_t?: ChartSeries;
    readonly ke_t?: ChartSeries;
    readonly pe_t?: ChartSeries;
    readonly p_t?: ChartSeries;
    readonly v1_t?: ChartSeries;
    readonly v2_t?: ChartSeries;
};

/** 自由实验台**未接入**的算法族的禁用理由（按算法族给出，不是笼统"不支持"） */
const UNSUPPORTED_REASONS: Readonly<Partial<Record<SolverKind, string>>> = {
    boris: '本实验台不含带电粒子与电磁场，Boris 的半步 kick-rotate-kick 没有作用对象',
    symplectic:
        '辛积分作为独立算法族尚未接入自由实验台；本增量已提供 Euler/RK4 对照，接入辛积分需与它们共享同一右端函数后再开放',
    verlet: '位置式 Verlet 面向多体近邻/约束体系；本实验台的约束用投影法处理，接入 Verlet 属后续增量',
    adaptive: '自适应步长尚未接入：误差对比依赖固定输出节拍与可枚举 substeps，自适应会让"同一节拍下比较精度"失去可比性',
    'discrete-event': '触地/碰撞目前按内部步边界判定，而非事件驱动推进；独立事件驱动算法属后续增量'
};

/** 算法可用性判定（供 `SolverBinding.availability` 与测试共用） */
export function freeLabAvailability(config: FreeLabConfig, kind: SolverKind): SolverAvailability {
    if (kind === 'analytical') {
        const outcome = solveAnalytical(config);
        return outcome.ok ? { available: true, branch: outcome.branch } : { available: false, reason: outcome.reason };
    }
    if (kind === 'euler' || kind === 'rk4') {
        return { available: true, branch: kind };
    }
    return {
        available: false,
        reason: UNSUPPORTED_REASONS[kind] ?? `自由实验台未接入求解算法 ${kind}`
    };
}

/**
 * 单调高精度时钟（Node 16+ 与浏览器均为全局）。
 *
 * 与 `models/base.ts` 同口径：引擎的 tsconfig 只带 ES2022 lib（不含 DOM），
 * 故在此就地声明 `performance.now()` 的最小结构类型，避免为了一个计时调用
 * 把整个 DOM lib 拉进引擎类型环境。
 */
declare const performance: { now(): number };

/** 单调时钟（不用于物理计算，只写进 meta） */
function now(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/** 逐体轨迹 → 图表（只取主物体与系统级量，键序固定） */
function buildCharts(config: FreeLabConfig, tracks: readonly ExperimentTrack[]): FreeLabCharts {
    const primary = tracks[0];
    const points = primary.points;
    const series = (yLabel: string, yUnit: string, pick: (index: number) => number): ChartSeries => ({
        xLabel: '时间',
        yLabel,
        xUnit: 's',
        yUnit,
        points: points.map((point, index) => ({ x: point.t, y: pick(index) }))
    });

    const speedAt = (index: number, bodyIndex = 0): number => freeLabVec.norm(tracks[bodyIndex].points[index].velocity);
    const sumEnergies = (index: number, field: 'kineticEnergy' | 'potentialEnergy'): number =>
        tracks.reduce((sum, track) => sum + (track.points[index][field] ?? 0), 0);

    const charts: {
        -readonly [K in keyof FreeLabCharts]: FreeLabCharts[K];
    } = {
        x_t: series('水平位移', 'm', index => points[index].position.x),
        y_t: series('竖直高度', 'm', index => points[index].position.y),
        v_t: series('速率', 'm/s', index => speedAt(index)),
        a_t: series('加速度大小', 'm/s²', index => freeLabVec.norm(points[index].acceleration ?? { x: 0, y: 0 })),
        energy_t: series(
            '系统总机械能',
            'J',
            index => sumEnergies(index, 'kineticEnergy') + sumEnergies(index, 'potentialEnergy')
        ),
        ke_t: series('系统总动能', 'J', index => sumEnergies(index, 'kineticEnergy')),
        pe_t: series('系统总势能', 'J', index => sumEnergies(index, 'potentialEnergy')),
        p_t: series('系统总动量（x 分量）', 'kg·m/s', index =>
            config.bodies.reduce(
                (sum, body, bodyIndex) => sum + body.mass * tracks[bodyIndex].points[index].velocity.x,
                0
            )
        )
    };

    if (tracks.length === 2) {
        charts.v1_t = series(`物体 ${tracks[0].bodyId} 速率`, 'm/s', index => speedAt(index, 0));
        charts.v2_t = series(`物体 ${tracks[1].bodyId} 速率`, 'm/s', index => speedAt(index, 1));
    }
    return charts;
}

/** 按不变量声明求值（诊断层唯一入口，渲染层不再自算守恒量） */
function evaluateInvariants(
    config: FreeLabConfig,
    tracks: readonly ExperimentTrack[],
    solver: SolverKind
): ExperimentConservedQuantity[] {
    const sampleCount = tracks[0].points.length;
    const indices = Array.from({ length: sampleCount }, (_, i) => i);

    const seriesByName: Readonly<Record<string, readonly number[]>> = {
        系统总机械能: indices.map(index =>
            tracks.reduce(
                (sum, track) =>
                    sum + (track.points[index].kineticEnergy ?? 0) + (track.points[index].potentialEnergy ?? 0),
                0
            )
        ),
        '总动量 x 分量': indices.map(index =>
            config.bodies.reduce(
                (sum, body, bodyIndex) => sum + body.mass * tracks[bodyIndex].points[index].velocity.x,
                0
            )
        ),
        '总动量 y 分量': indices.map(index =>
            config.bodies.reduce(
                (sum, body, bodyIndex) => sum + body.mass * tracks[bodyIndex].points[index].velocity.y,
                0
            )
        )
    };

    // 数值解的守恒量只近似成立：容差按方法给（解析 1e-9，数值 1e-6，均相对初值量级）
    const relative = solver === 'analytical' ? 1e-9 : 1e-6;

    return FREE_LAB_MODEL.invariants.map(invariant => {
        const values = seriesByName[invariant.name];
        const initialValue = values[0];
        const finalValue = values[values.length - 1];
        const maxDeviation = values.reduce((max, value) => Math.max(max, Math.abs(value - initialValue)), 0);
        const tolerance = Math.max(relative, invariant.tolerance) * Math.max(1, Math.abs(initialValue));
        return {
            name: invariant.name,
            law: invariant.law,
            initialValue,
            finalValue,
            maxDeviation,
            tolerance,
            conserved: maxDeviation <= tolerance,
            unit: invariant.unit,
            kind: invariant.kind
        };
    });
}

/** 诊断装配 */
function buildDiagnostics(
    config: FreeLabConfig,
    tracks: readonly ExperimentTrack[],
    solver: SolverKind
): ExperimentDiagnostics {
    const conservedQuantities = evaluateInvariants(config, tracks, solver);
    const energyIndex = conservedQuantities.findIndex(q => q.name === '系统总机械能');
    const pxIndex = conservedQuantities.findIndex(q => q.name === '总动量 x 分量');
    const pyIndex = conservedQuantities.findIndex(q => q.name === '总动量 y 分量');
    const energy = conservedQuantities[energyIndex];
    const px = conservedQuantities[pxIndex];
    const py = conservedQuantities[pyIndex];

    const throughoutFinite = tracks.every(track =>
        track.points.every(point =>
            Number.isFinite(
                point.t +
                    point.position.x +
                    point.position.y +
                    point.velocity.x +
                    point.velocity.y +
                    (point.acceleration?.x ?? 0) +
                    (point.acceleration?.y ?? 0)
            )
        )
    );

    const warnings: string[] = [];
    const dissipative = isDissipative(config);
    if (!dissipative && !energy.conserved) {
        // 注意措辞：带碰撞/触地的配置里，事件落点被量化到内部步边界，误差随 substeps
        // 下降**不一定单调**（相位对齐会造成抖动，见契约文档 §3.3 实测表），所以这里
        // 只能说"通常可减小"，不能说"必然单调下降"。
        warnings.push(
            `非耗散配置下机械能漂移 ${energy.maxDeviation.toExponential(3)} J 超过容差 ` +
                `${energy.tolerance.toExponential(3)} J：这是${solver === 'analytical' ? '解析分支的数值舍入' : '数值方法的截断误差'}；` +
                `提高 substeps 通常可减小（含碰撞/触地的配置因事件时间量化，不保证单调）`
        );
    }
    if (dissipative && energy.finalValue > energy.initialValue * (1 + 1e-12) && energy.initialValue !== 0) {
        warnings.push('耗散配置下机械能不应增加，请检查求解器步长或事件处理');
    }
    if (!throughoutFinite) warnings.push('轨迹出现非有限数值（NaN/Infinity），求解结果不可用');

    return {
        conservedQuantities,
        energy: {
            initial: energy.initialValue,
            final: energy.finalValue,
            maxDrift: energy.maxDeviation,
            dissipative
        },
        momentum: {
            initial: { x: px.initialValue, y: py.initialValue },
            final: { x: px.finalValue, y: py.finalValue },
            maxDrift: Math.max(px.maxDeviation, py.maxDeviation)
        },
        withinRange: throughoutFinite,
        warnings
    };
}

/**
 * 求解自由实验台（唯一入口）。
 *
 * 默认算法 `analytical`；显式请求不可用算法时抛 `SolverUnavailableError`（带理由）。
 */
export function runFreeLab(configInput: FreeLabConfig, request: SolverRunRequest = {}): ExperimentSimulation {
    const started = now();
    const config = normalizeFreeLabConfig(configInput);
    const requestedSolver = request.solver ?? 'analytical';
    const substeps = request.substeps ?? 1;
    if (!Number.isInteger(substeps) || substeps < 1) {
        throw new RangeError(`substeps 必须为 ≥1 的整数，收到 ${String(substeps)}`);
    }

    const availability = freeLabAvailability(config, requestedSolver);
    if (!availability.available) {
        throw new SolverUnavailableError(FREE_LAB_MODEL.modelId, requestedSolver, availability.reason ?? '不可用');
    }

    const grid = timeGrid(config);
    let tracks: readonly ExperimentTrack[];
    let events: readonly ExperimentEvent[];
    let warnings: readonly string[];

    if (requestedSolver === 'euler' || requestedSolver === 'rk4') {
        const numerical = solveFreeLabNumerical(config, requestedSolver, substeps);
        tracks = numerical.tracks;
        events = numerical.events;
        warnings = numerical.warnings;
    } else {
        const outcome = solveAnalytical(config);
        if (!outcome.ok) {
            // 理论上不可达（availability 已判定），保留以防两条判定路径漂移
            throw new SolverUnavailableError(FREE_LAB_MODEL.modelId, 'analytical', outcome.reason);
        }
        tracks = outcome.tracks;
        events = outcome.events;
        warnings = [
            `解析解分支 ${outcome.branch}：${outcome.description}`,
            ...outcome.assumptions.map(assumption => `解析前提：${assumption}`)
        ];
    }

    const diagnostics = buildDiagnostics(config, tracks, requestedSolver);
    const allWarnings = [...warnings, ...diagnostics.warnings];
    if (requestedSolver !== 'analytical') {
        allWarnings.push(
            `本次由显式指定的 ${requestedSolver.toUpperCase()} 求解（默认算法为 analytical）；图表/读数均取自本算法自身结果`
        );
    }
    if (requestedSolver === 'analytical' && substeps !== 1) {
        // 解析解逐点求值，不存在"内部子步"：请求值只记录不生效，必须说清楚，
        // 否则 UI 会以为自己拿到了更精确的能量图。
        allWarnings.push(
            `解析分支不使用 substeps（本次 substeps=${substeps} 未生效；需要更细的采样请改 time.sampleCount）`
        );
    }

    return {
        meta: {
            experimentId: FREE_LAB_MODEL.modelId,
            experimentVersion: FREE_LAB_MODEL.version,
            contractVersion: EXPERIMENT_CONTRACT_VERSION,
            solver: requestedSolver,
            requestedSolver,
            substeps,
            configHash: freeLabConfigHash(config),
            duration: config.time.duration,
            sampleCount: config.time.sampleCount,
            dt: grid.dt,
            computationTime: now() - started,
            timestamp: request.timestamp ?? new Date().toISOString()
        },
        tracks,
        charts: buildCharts(config, tracks),
        events,
        diagnostics,
        warnings: allWarnings,
        errors: []
    };
}

/** 仅解析参考解（`SolverBinding.reference`）：配置不满足解析条件时返回 `null` */
export function freeLabReference(config: FreeLabConfig): ExperimentSimulation | null {
    const availability = freeLabAvailability(config, 'analytical');
    if (!availability.available) return null;
    return runFreeLab(config, { solver: 'analytical' });
}

/** 某时刻各体的插值状态（回放层与测量层共用；线性插值，不重新积分） */
export function sampleBodiesAt(
    config: FreeLabConfig,
    simulation: ExperimentSimulation,
    time: number
): readonly { bodyId: string; mass: number; position: Vector2D; velocity: Vector2D }[] {
    const dt = simulation.meta.dt;
    const clamped = Math.min(Math.max(time, 0), simulation.meta.duration);
    const raw = dt > 0 ? clamped / dt : 0;
    return simulation.tracks.map((track, index) => {
        const points = track.points;
        const i0 = Math.min(Math.floor(raw), points.length - 1);
        const i1 = Math.min(i0 + 1, points.length - 1);
        const weight = Math.min(Math.max(raw - i0, 0), 1);
        const a = points[i0];
        const b = points[i1];
        return {
            bodyId: track.bodyId,
            mass: config.bodies[index].mass,
            position: {
                x: a.position.x + (b.position.x - a.position.x) * weight,
                y: a.position.y + (b.position.y - a.position.y) * weight
            },
            velocity: {
                x: a.velocity.x + (b.velocity.x - a.velocity.x) * weight,
                y: a.velocity.y + (b.velocity.y - a.velocity.y) * weight
            }
        };
    });
}

/** 与既有 `SimulationResult` 的可对接片段（`meta.model` 有意不伪造） */
export interface SimulationResultParts {
    readonly meta: { readonly solver: SimulationResult['meta']['solver'] };
    readonly trajectories: TrajectoryPoint[][];
    readonly charts: Partial<SimulationResult['charts']>;
    readonly notes: string;
}

/**
 * 投影成既有 `SimulationResult` 的字段片段。
 *
 * 用途：让自由实验台的轨迹/图表可以喂给现有渲染通道与图表类型化读取
 * （`chartsOf` / `getChart` 的键语义不变）。**不**构造完整 `SimulationResult`，
 * 因为 `meta.model` 必须是 `ModelType`，而自由实验台不是模型表成员。
 */
export function toSimulationResultParts(simulation: ExperimentSimulation): SimulationResultParts {
    return {
        meta: {
            solver: simulation.meta.solver === 'analytical' ? 'analytical' : 'numerical'
        },
        trajectories: simulation.tracks.map(track => track.points.map(point => ({ ...point }))),
        charts: simulation.charts,
        notes: 'trajectories/tracks 同序；charts 键取自既有 ChartKey 词汇；meta.model 需由调用方按其场景决定'
    };
}
