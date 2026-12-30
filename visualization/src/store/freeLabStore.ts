import { create } from 'zustand';
import {
    ExperimentConfigError,
    FREE_LAB_CONFIG_CODEC,
    FREE_LAB_MEASUREMENT,
    SolverUnavailableError,
    compareSolvers,
    createFreeLabPlayback,
    defaultFreeLabConfig,
    freeLabAvailability,
    readFreeLabConfigText,
    runFreeLab,
    sampleBodiesAt
} from 'physics-core';
import type {
    ExperimentSimulation,
    FreeLabBodyConfig,
    FreeLabCollisionConfig,
    FreeLabConfig,
    FreeLabConstraintConfig,
    FreeLabDampingConfig,
    FreeLabGravityConfig,
    FreeLabGroundConfig,
    FreeLabSpringConfig,
    FreeLabTimeConfig,
    MeasurementValue,
    PlaybackController,
    PlaybackFrame,
    SolverComparison,
    SolverKind,
    Vector2D
} from 'physics-core';
import {
    buildShareUrl,
    decodeShareToken,
    readShareToken,
    readStoredConfig,
    writeStoredConfig
} from '../components/free-lab/freeLabShare';
import { readAtNearestFrame } from '../components/free-lab/freeLabMeasure';

/**
 * 自由实验台（WP07 增量 3）状态层。
 *
 * 职责边界：
 *   - **配置是真源**：`config` 是一份纯 JSON 的 `FreeLabConfig`，每次编辑都走
 *     `FREE_LAB_CONFIG_CODEC.normalize`（未知字段/越界/跨字段矛盾一律拒绝并给出路径），
 *     合法才落库 —— UI 不会出现"面板显示 5 kg，引擎按 3 kg 算"的漂移。
 *   - **solver 与 substeps 不在配置里**：所以"切换算法"在类型层就不可能改到实验配置，
 *     只触发重算（需求 §7 的"只重算不改配置"是结构保证，不靠自觉）。
 *   - **单一时间源**：`time` 只由 `PlaybackController`（`ExperimentDefinition.playback`）
 *     推进；画布帧与测量读数都从 `time` 派生，不存在第二个时钟。
 *   - **读数取最近帧**：`readings` 由 `readAtNearestFrame` 在 `round(t/dt)` 帧上读取，
 *     与插值渲染分开，便于"这个数读的是哪一帧"可核对。
 *   - **撤销/重做**：快照式历史，深度 60（需求 ≥50）。拖拽与滑块用
 *     `beginGesture/endGesture` 把一串连续修改收成一步。
 */

/** 撤销栈深度（需求 ≥50 步，取 60 留余量） */
export const FREE_LAB_HISTORY_LIMIT = 60;

/** 误差对比的固定时间戳：让证据日志可逐字节复现（只影响 meta.timestamp） */
const COMPARISON_TIMESTAMP = '2026-01-01T00:00:00.000Z';

/** 新增物体的配色轮转（纯展示） */
const BODY_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706', '#7c3aed', '#0891b2'];

export type FreeLabDragMode = 'move' | 'velocity';

export interface FreeLabNotice {
    readonly kind: 'info' | 'error';
    readonly message: string;
    /** 被拒绝 / 被忽略的字段路径（JSON 导入与参数校验共用） */
    readonly paths?: readonly string[];
}

export interface FreeLabState {
    config: FreeLabConfig;
    configHash: string;
    simulation: ExperimentSimulation | null;
    /** 当前回放帧（连续插值，供画布） */
    frame: PlaybackFrame | null;
    /** 最近帧读数（离散，供面板与画布浮层） */
    readings: readonly MeasurementValue[];
    frameIndex: number;
    /** 读数对应的帧时刻（= frameIndex × dt） */
    readTime: number;
    time: number;
    playing: boolean;
    speed: number;
    tools: readonly string[];
    /** 实际执行的算法（解析不可用时自动切到 RK4，并在 solveNotice 说明） */
    solver: SolverKind;
    substeps: number;
    solveError: string | null;
    solveNotice: string | null;
    comparison: SolverComparison | null;
    comparisonError: string | null;
    notice: FreeLabNotice | null;
    ignoredPaths: readonly string[];
    selectedBodyId: string | null;
    selectedSpringId: string | null;
    dragMode: FreeLabDragMode;
    undoStack: readonly FreeLabConfig[];
    redoStack: readonly FreeLabConfig[];
}

export interface FreeLabActions {
    /** 首次挂载：分享链接 > 本地存档 > 默认配置 */
    hydrate: (href?: string) => void;
    undo: () => void;
    redo: () => void;
    /** 一次连续操作（拖拽 / 拖动滑块）开始：快照当前配置 */
    beginGesture: () => void;
    /** 连续操作结束：把快照压入历史并重解 */
    endGesture: () => void;
    addBody: () => void;
    removeBody: (id: string) => void;
    selectBody: (id: string | null) => void;
    updateBody: (id: string, patch: Partial<FreeLabBodyConfig>) => void;
    /** 拖拽中：只改配置与画面，不重解、不记历史 */
    moveBodyLive: (id: string, position: Vector2D) => void;
    addSpring: () => void;
    updateSpring: (id: string, patch: Partial<FreeLabSpringConfig>) => void;
    removeSpring: (id: string) => void;
    selectSpring: (id: string | null) => void;
    addConstraint: (bodyId: string, kind: FreeLabConstraintConfig['kind']) => void;
    removeConstraint: (id: string) => void;
    setGravity: (patch: Partial<FreeLabGravityConfig>) => void;
    setDamping: (patch: Partial<FreeLabDampingConfig>) => void;
    setGround: (patch: Partial<FreeLabGroundConfig>) => void;
    setCollisions: (patch: Partial<FreeLabCollisionConfig>) => void;
    setTimeConfig: (patch: Partial<FreeLabTimeConfig>) => void;
    setSolver: (kind: SolverKind) => void;
    setSubsteps: (substeps: number) => void;
    runComparison: () => void;
    toggleTool: (id: string) => void;
    setTools: (ids: readonly string[]) => void;
    setDragMode: (mode: FreeLabDragMode) => void;
    play: () => void;
    pause: () => void;
    togglePlay: () => void;
    resetPlayback: () => void;
    step: (direction: 1 | -1) => void;
    seek: (time: number) => void;
    /** 每帧推进（墙钟秒数），由组件 rAF 调用 —— 唯一的时间推进入口 */
    advance: (wallClockDt: number) => void;
    setSpeed: (speed: number) => void;
    importJson: (text: string, mode: 'reject' | 'ignore') => void;
    exportJson: () => string;
    shareLink: () => string;
    resetLab: () => void;
    dismissNotice: () => void;
    /** 数值控件越界被夹取时的可见提示（验收 D4：不允许静默夹取） */
    notifyAdjusted: (message: string) => void;
    /** 重新取景：按当前配置重解并把视野复位到内容包围盒（验收 D6） */
    fitContent: () => void;
}

export type FreeLabStore = FreeLabState & FreeLabActions;

// ─────────────────────────────────────────────────────────────────────────────
// 模块级可变状态（与 compositionStore / managedPlayback 同构）
// ─────────────────────────────────────────────────────────────────────────────

/** 回放控制器：唯一时间源；配置重解后重建 */
let controller: PlaybackController | null = null;
/** 连续操作开始时的配置快照（非 null 表示正处于一次手势中） */
let gestureSnapshot: FreeLabConfig | null = null;
/**
 * 最近一次有效的全局阻尼系数。
 *
 * 引擎契约要求 `damping.enabled === true` 时 `coefficient > 0`，所以勾选阻尼时必须
 * 立刻给一个有效值（否则 `normalize` 拒绝 → 复选框"点了就弹回"，见验收 D1）。
 * 取消勾选后再勾上应恢复用户上次调好的系数，而不是每次重置成默认值。
 */
let lastDampingCoefficient = 0.1;
/**
 * 数值控件越界提示的"待保留"文案。
 *
 * 顺序问题：`onClamp` 先于 `onChange` 触发，而 `onChange` 会走 `commit`，
 * `commit` 成功时会把 notice 清空。若不中转，提示刚显示就被同一次提交抹掉
 * （验收 D4 里"质量输入 0 无可见反馈"就是这个 bug）。这里让提示跨越一次提交。
 */
let pendingAdjustment: string | null = null;

function storage(): Storage | null {
    try {
        return typeof window === 'undefined' ? null : window.localStorage;
    } catch {
        return null;
    }
}

function errorMessage(error: unknown): string {
    if (error instanceof SolverUnavailableError) return `算法不可用：${error.message}`;
    if (error instanceof Error) return error.message;
    return String(error);
}

function issuePaths(error: unknown): readonly string[] | undefined {
    if (error instanceof ExperimentConfigError) {
        return error.issues.map(issue => `${issue.field}：${issue.reason}`);
    }
    if (error instanceof Error) return [error.message];
    return undefined;
}

function nextId(prefix: string, taken: readonly string[]): string {
    let index = 1;
    while (taken.includes(`${prefix}${index}`)) index += 1;
    return `${prefix}${index}`;
}

/**
 * 空白实验台 = 引擎默认配置，但**关闭地面**。
 *
 * 原因：引擎默认配置里小球会在 2 s 内触地，触地事件让解析分支不可用
 *（"存在法向冲量与摩擦/反弹事件，闭式解不成立"），于是打开实验台第一眼就
 * 落在"解析解不可用、误差对比禁用"上。关掉地面后是纯自由落体（`free-2d` 分支），
 * 解析解可用、误差对比开箱可用；学生想研究反弹时再勾上「地面」，届时界面会
 * 明确说明"已自动切到 RK4"，正好是一个教学点。
 */
export function freeLabDefaultConfig(): FreeLabConfig {
    const base = defaultFreeLabConfig();
    return {
        ...base,
        title: '自由实验台',
        environment: {
            ...base.environment,
            ground: { ...base.environment.ground, enabled: false }
        }
    };
}

interface RuntimeView {
    readonly frame: PlaybackFrame | null;
    readonly readings: readonly MeasurementValue[];
    readonly frameIndex: number;
    readonly readTime: number;
}

/** 由「配置 + 结果 + 工具 + 时刻」派生画面帧与读数（唯一派生入口） */
function runtimeOf(
    config: FreeLabConfig,
    simulation: ExperimentSimulation | null,
    tools: readonly string[],
    time: number
): RuntimeView {
    if (!simulation) return { frame: null, readings: [], frameIndex: 0, readTime: 0 };
    const duration = simulation.meta.duration;
    const clamped = Math.min(Math.max(Number.isFinite(time) ? time : 0, 0), duration);
    const frame: PlaybackFrame = {
        time: clamped,
        progress: duration > 0 ? clamped / duration : 0,
        bodies: sampleBodiesAt(config, simulation, clamped).map(body => ({
            bodyId: body.bodyId,
            position: body.position,
            velocity: body.velocity
        }))
    };
    const { frameIndex, frameTime, values } = readAtNearestFrame(config, simulation, clamped, tools);
    return { frame, readings: values, frameIndex, readTime: frameTime };
}

interface SolveOutcome {
    readonly simulation: ExperimentSimulation | null;
    readonly solver: SolverKind;
    readonly solveError: string | null;
    readonly solveNotice: string | null;
}

/**
 * 求解（唯一入口）。
 *
 * 解析解只在三类配置下可用（见引擎 `analytical.ts`）；不可用时**自动降到 RK4**
 * 并给出理由 —— 否则学生加第二个物体就会得到一块空白画布。注意自动降级只改
 * "用哪个算法算"，`config` 一个字节都不动。
 */
function solveConfig(config: FreeLabConfig, solver: SolverKind, substeps: number): SolveOutcome {
    let effective = solver;
    let notice: string | null = null;
    const availability = freeLabAvailability(config, effective);
    if (!availability.available) {
        if (effective === 'analytical') {
            effective = 'rk4';
            notice = `解析解不适用于当前配置（${availability.reason ?? '条件不满足'}），已自动切换到 RK4；实验配置未改动`;
        } else {
            return {
                simulation: null,
                solver: effective,
                solveError: availability.reason ?? '算法不可用',
                solveNotice: null
            };
        }
    }
    try {
        return {
            simulation: runFreeLab(config, { solver: effective, substeps }),
            solver: effective,
            solveError: null,
            solveNotice: notice
        };
    } catch (error) {
        return { simulation: null, solver: effective, solveError: errorMessage(error), solveNotice: notice };
    }
}

/** 创建 store */
export const useFreeLabStore = create<FreeLabStore>()((set, get) => {
    const defaultTools = FREE_LAB_MEASUREMENT.tools.map(tool => tool.id);
    const initialConfig = freeLabDefaultConfig();
    const initialOutcome = solveConfig(initialConfig, 'analytical', 1);

    /** 派生并写入回放/读数 */
    const syncRuntime = (
        overrides: {
            config?: FreeLabConfig;
            simulation?: ExperimentSimulation | null;
            tools?: readonly string[];
            time?: number;
        } = {}
    ): void => {
        const state = get();
        const config = overrides.config ?? state.config;
        const simulation = overrides.simulation === undefined ? state.simulation : overrides.simulation;
        const tools = overrides.tools ?? state.tools;
        const time = overrides.time === undefined ? state.time : overrides.time;
        const runtime = runtimeOf(config, simulation, tools, time);
        set({
            frame: runtime.frame,
            readings: runtime.readings,
            frameIndex: runtime.frameIndex,
            readTime: runtime.readTime,
            time
        });
    };

    /** 安装一次求解结果：重建回放控制器并把时间轴复位（或夹住） */
    const installSimulation = (
        config: FreeLabConfig,
        request: { solver: SolverKind; substeps: number },
        resetPlayhead: boolean
    ): void => {
        const outcome = solveConfig(config, request.solver, request.substeps);
        controller = outcome.simulation
            ? createFreeLabPlayback(config, outcome.simulation, { speed: get().speed })
            : null;
        const duration = outcome.simulation?.meta.duration ?? 0;
        const time = resetPlayhead ? 0 : Math.min(get().time, duration);
        controller?.seek(time);
        set({
            simulation: outcome.simulation,
            solver: outcome.solver,
            solveError: outcome.solveError,
            solveNotice: outcome.solveNotice,
            playing: false,
            time,
            configHash: FREE_LAB_CONFIG_CODEC.hash(config),
            // 误差表只对"产生它的那份配置"有效：配置或算法一变就清掉，避免误读旧表（验收 D2）
            comparison: null,
            comparisonError: null
        });
        syncRuntime({ config, simulation: outcome.simulation, time });
    };

    /**
     * 提交一份新配置：先 normalize（非法直接拒绝并给出路径），再决定是否重解。
     * `resolve=false` 用于拖拽过程中的实时预览（不重解、不写历史）。
     */
    const commit = (
        next: FreeLabConfig,
        options: { remember?: boolean; resolve?: boolean; resetPlayhead?: boolean } = {}
    ): boolean => {
        const { remember = true, resolve = true, resetPlayhead = true } = options;
        const previous = get().config;
        let config: FreeLabConfig;
        try {
            config = FREE_LAB_CONFIG_CODEC.normalize(next);
        } catch (error) {
            set({
                notice: { kind: 'error', message: `参数被拒绝：${errorMessage(error)}`, paths: issuePaths(error) }
            });
            return false;
        }
        const history: Partial<FreeLabStore> =
            remember && gestureSnapshot === null
                ? { undoStack: [...get().undoStack, previous].slice(-FREE_LAB_HISTORY_LIMIT), redoStack: [] }
                : {};
        if (config.environment.damping.coefficient > 0) {
            lastDampingCoefficient = config.environment.damping.coefficient;
        }
        const adjustment = pendingAdjustment;
        pendingAdjustment = null;
        set({
            config,
            configHash: FREE_LAB_CONFIG_CODEC.hash(config),
            notice: adjustment ? { kind: 'info', message: adjustment } : null,
            ...history
        });
        if (resolve) {
            installSimulation(config, { solver: get().solver, substeps: get().substeps }, resetPlayhead);
            writeStoredConfig(storage(), config);
        } else {
            syncRuntime({ config });
        }
        return true;
    };

    const applyBody = (config: FreeLabConfig, id: string, patch: Partial<FreeLabBodyConfig>): FreeLabConfig => ({
        ...config,
        bodies: config.bodies.map(body => (body.id === id ? { ...body, ...patch } : body))
    });

    return {
        config: initialConfig,
        configHash: FREE_LAB_CONFIG_CODEC.hash(initialConfig),
        simulation: initialOutcome.simulation,
        frame: null,
        readings: [],
        frameIndex: 0,
        readTime: 0,
        time: 0,
        playing: false,
        speed: 1,
        tools: defaultTools,
        solver: initialOutcome.solver,
        substeps: 1,
        solveError: initialOutcome.solveError,
        solveNotice: initialOutcome.solveNotice,
        comparison: null,
        comparisonError: null,
        notice: null,
        ignoredPaths: [],
        selectedBodyId: initialConfig.bodies[0]?.id ?? null,
        selectedSpringId: null,
        dragMode: 'move',
        undoStack: [],
        redoStack: [],

        hydrate: href => {
            const target = href ?? (typeof window === 'undefined' ? '' : window.location.href);
            let config: FreeLabConfig | null = null;
            let notice: FreeLabNotice | null = null;
            const token = target ? readShareToken(target) : null;
            if (token) {
                try {
                    config = decodeShareToken(token);
                    notice = { kind: 'info', message: '已从分享链接载入实验配置' };
                } catch (error) {
                    notice = {
                        kind: 'error',
                        message: `分享链接无效：${errorMessage(error)}`,
                        paths: issuePaths(error)
                    };
                }
            }
            if (!config) {
                const stored = readStoredConfig(storage());
                if (stored) {
                    config = stored;
                    notice = { kind: 'info', message: '已恢复上次编辑的实验配置' };
                }
            }
            const base = config ?? freeLabDefaultConfig();
            set({
                config: base,
                configHash: FREE_LAB_CONFIG_CODEC.hash(base),
                undoStack: [],
                redoStack: [],
                ignoredPaths: [],
                selectedBodyId: base.bodies[0]?.id ?? null,
                selectedSpringId: null,
                notice
            });
            installSimulation(base, { solver: get().solver, substeps: get().substeps }, true);
            if (config) writeStoredConfig(storage(), base);
        },

        undo: () => {
            const state = get();
            const previous = state.undoStack.at(-1);
            if (!previous) return;
            set({
                undoStack: state.undoStack.slice(0, -1),
                redoStack: [...state.redoStack, state.config].slice(-FREE_LAB_HISTORY_LIMIT),
                config: previous,
                configHash: FREE_LAB_CONFIG_CODEC.hash(previous),
                notice: null
            });
            installSimulation(previous, { solver: state.solver, substeps: state.substeps }, true);
            writeStoredConfig(storage(), previous);
        },

        redo: () => {
            const state = get();
            const next = state.redoStack.at(-1);
            if (!next) return;
            set({
                redoStack: state.redoStack.slice(0, -1),
                undoStack: [...state.undoStack, state.config].slice(-FREE_LAB_HISTORY_LIMIT),
                config: next,
                configHash: FREE_LAB_CONFIG_CODEC.hash(next),
                notice: null
            });
            installSimulation(next, { solver: state.solver, substeps: state.substeps }, true);
            writeStoredConfig(storage(), next);
        },

        beginGesture: () => {
            gestureSnapshot = get().config;
        },

        endGesture: () => {
            const snapshot = gestureSnapshot;
            gestureSnapshot = null;
            if (!snapshot) return;
            if (FREE_LAB_CONFIG_CODEC.hash(snapshot) === get().configHash) {
                // 拖了但没改（原地松手）：不留空历史步，但仍要把拖拽中省掉的求解补上
                installSimulation(get().config, { solver: get().solver, substeps: get().substeps }, true);
                return;
            }
            set(state => ({
                undoStack: [...state.undoStack, snapshot].slice(-FREE_LAB_HISTORY_LIMIT),
                redoStack: []
            }));
            installSimulation(get().config, { solver: get().solver, substeps: get().substeps }, true);
            writeStoredConfig(storage(), get().config);
        },

        addBody: () => {
            const state = get();
            const config = state.config;
            const index = config.bodies.length;
            const body: FreeLabBodyConfig = {
                id: nextId(
                    'b',
                    config.bodies.map(item => item.id)
                ),
                label: `物体 ${index + 1}`,
                mass: 1,
                radius: 0.1,
                position: { x: index * 0.8, y: 1 },
                velocity: { x: 0, y: 0 },
                color: BODY_COLORS[index % BODY_COLORS.length] ?? '#2563eb'
            };
            if (commit({ ...config, bodies: [...config.bodies, body] })) set({ selectedBodyId: body.id });
        },

        removeBody: id => {
            const state = get();
            if (state.config.bodies.length <= 1) {
                set({ notice: { kind: 'error', message: '至少需要保留一个物体' } });
                return;
            }
            const config: FreeLabConfig = {
                ...state.config,
                bodies: state.config.bodies.filter(body => body.id !== id),
                springs: state.config.springs.filter(spring => spring.body !== id),
                constraints: state.config.constraints.filter(constraint => constraint.body !== id)
            };
            if (commit(config)) {
                set({
                    selectedBodyId: state.selectedBodyId === id ? null : state.selectedBodyId,
                    selectedSpringId: null
                });
            }
        },

        selectBody: id => set({ selectedBodyId: id }),

        updateBody: (id, patch) => {
            const state = get();
            if (!state.config.bodies.some(body => body.id === id)) return;
            commit(applyBody(state.config, id, patch));
        },

        moveBodyLive: (id, position) => {
            const state = get();
            if (!state.config.bodies.some(body => body.id === id)) return;
            commit(applyBody(state.config, id, { position }), { remember: false, resolve: false });
        },

        addSpring: () => {
            const state = get();
            const bodyId = state.selectedBodyId ?? state.config.bodies[0]?.id;
            const body = state.config.bodies.find(item => item.id === bodyId);
            if (!body) return;
            const spring: FreeLabSpringConfig = {
                id: nextId(
                    's',
                    state.config.springs.map(item => item.id)
                ),
                label: `弹簧 ${state.config.springs.length + 1}`,
                body: body.id,
                anchor: { x: body.position.x, y: body.position.y + 0.8 },
                stiffness: 20,
                naturalLength: 0.8,
                damping: 0
            };
            if (commit({ ...state.config, springs: [...state.config.springs, spring] })) {
                set({ selectedSpringId: spring.id });
            }
        },

        updateSpring: (id, patch) => {
            const state = get();
            if (!state.config.springs.some(spring => spring.id === id)) return;
            commit({
                ...state.config,
                springs: state.config.springs.map(spring => (spring.id === id ? { ...spring, ...patch } : spring))
            });
        },

        removeSpring: id => {
            const state = get();
            if (commit({ ...state.config, springs: state.config.springs.filter(spring => spring.id !== id) })) {
                set({ selectedSpringId: state.selectedSpringId === id ? null : state.selectedSpringId });
            }
        },

        selectSpring: id => set({ selectedSpringId: id }),

        addConstraint: (bodyId, kind) => {
            const state = get();
            if (!state.config.bodies.some(body => body.id === bodyId)) return;
            const others = state.config.constraints.filter(constraint => constraint.body !== bodyId);
            const constraint: FreeLabConstraintConfig = {
                id: nextId(
                    'c',
                    state.config.constraints.map(item => item.id)
                ),
                label: kind === 'pin' ? '固定支座' : '水平导轨',
                body: bodyId,
                kind
            };
            commit({ ...state.config, constraints: [...others, constraint] });
        },

        removeConstraint: id => {
            const state = get();
            commit({ ...state.config, constraints: state.config.constraints.filter(item => item.id !== id) });
        },

        setGravity: patch => {
            const state = get();
            commit({
                ...state.config,
                environment: {
                    ...state.config.environment,
                    gravity: { ...state.config.environment.gravity, ...patch }
                }
            });
        },

        setDamping: patch => {
            const state = get();
            const current = state.config.environment.damping;
            const merged: FreeLabDampingConfig = { ...current, ...patch };
            // 勾选阻尼但系数还是 0/缺失 → 自动补一个有效系数（用户显式把系数改成 0 仍会被引擎拒绝）
            const coefficient =
                patch.enabled === true && patch.coefficient === undefined && !(merged.coefficient > 0)
                    ? lastDampingCoefficient > 0
                        ? lastDampingCoefficient
                        : 0.1
                    : merged.coefficient;
            commit({
                ...state.config,
                environment: {
                    ...state.config.environment,
                    damping: { ...merged, coefficient }
                }
            });
        },

        setGround: patch => {
            const state = get();
            commit({
                ...state.config,
                environment: {
                    ...state.config.environment,
                    ground: { ...state.config.environment.ground, ...patch }
                }
            });
        },

        setCollisions: patch => {
            const state = get();
            commit({ ...state.config, collisions: { ...state.config.collisions, ...patch } });
        },

        setTimeConfig: patch => {
            const state = get();
            commit({ ...state.config, time: { ...state.config.time, ...patch } });
        },

        setSolver: kind => {
            const state = get();
            const availability = freeLabAvailability(state.config, kind);
            if (!availability.available) {
                set({
                    notice: {
                        kind: 'error',
                        message: `算法 ${kind} 不可用：${availability.reason ?? '条件不满足'}`
                    }
                });
                return;
            }
            // 只重算，不改配置：config 与 configHash 保持原引用/原值
            installSimulation(state.config, { solver: kind, substeps: state.substeps }, false);
        },

        setSubsteps: substeps => {
            const state = get();
            const value = Math.round(substeps);
            if (!Number.isInteger(value) || value < 1 || value > 64) {
                set({ notice: { kind: 'error', message: '子步数必须是 1–64 的整数' } });
                return;
            }
            set({ substeps: value });
            installSimulation(state.config, { solver: state.solver, substeps: value }, false);
        },

        runComparison: () => {
            const state = get();
            try {
                const comparison = compareSolvers(state.config, {
                    substeps: [1, 2, 4, 8, 16],
                    timestamp: COMPARISON_TIMESTAMP
                });
                set({ comparison, comparisonError: null });
            } catch (error) {
                set({ comparison: null, comparisonError: errorMessage(error) });
            }
        },

        toggleTool: id => {
            const state = get();
            const tools = state.tools.includes(id) ? state.tools.filter(item => item !== id) : [...state.tools, id];
            set({ tools });
            syncRuntime({ tools });
        },

        setTools: ids => {
            set({ tools: [...ids] });
            syncRuntime({ tools: ids });
        },

        setDragMode: mode => set({ dragMode: mode }),

        play: () => {
            const state = get();
            if (!state.simulation || !controller) return;
            if (state.time >= state.simulation.meta.duration) controller.seek(0);
            const next = controller.play();
            set({ playing: next.playing, time: next.time });
            syncRuntime({ time: next.time });
        },

        pause: () => {
            if (!controller) return;
            const next = controller.pause();
            set({ playing: next.playing });
        },

        togglePlay: () => {
            if (get().playing) get().pause();
            else get().play();
        },

        resetPlayback: () => {
            if (!controller) return;
            controller.pause();
            const next = controller.seek(0);
            set({ playing: false, time: next.time });
            syncRuntime({ time: next.time });
        },

        step: direction => {
            const state = get();
            if (!state.simulation || !controller) return;
            const dt = state.simulation.meta.dt;
            const next = Math.min(Math.max(state.time + direction * dt, 0), state.simulation.meta.duration);
            controller.pause();
            const seeked = controller.seek(next);
            set({ playing: false, time: seeked.time });
            syncRuntime({ time: seeked.time });
        },

        seek: time => {
            const state = get();
            if (!state.simulation || !controller) return;
            const seeked = controller.seek(time);
            set({ time: seeked.time, playing: seeked.playing });
            syncRuntime({ time: seeked.time });
        },

        advance: wallClockDt => {
            const state = get();
            if (!controller || !state.playing) return;
            const next = controller.tick(wallClockDt);
            set({ time: next.time, playing: next.playing });
            syncRuntime({ time: next.time });
        },

        setSpeed: speed => {
            const value = Number.isFinite(speed) && speed > 0 ? speed : 1;
            controller?.setSpeed(value);
            set({ speed: value });
        },

        importJson: (text, mode) => {
            try {
                const result = readFreeLabConfigText(text, { unknownFields: mode });
                if (!commit(result.config)) return;
                const ignored = result.ignoredPaths;
                const message =
                    ignored.length > 0
                        ? `已导入配置；忽略 ${ignored.length} 个未建模字段：${ignored.join('、')}`
                        : '已导入配置（全部字段均已建模）';
                set({
                    ignoredPaths: ignored,
                    notice: { kind: 'info', message, paths: ignored.length > 0 ? ignored : undefined }
                });
            } catch (error) {
                set({
                    ignoredPaths: [],
                    notice: { kind: 'error', message: `导入失败：${errorMessage(error)}`, paths: issuePaths(error) }
                });
            }
        },

        exportJson: () => FREE_LAB_CONFIG_CODEC.serialize(get().config),

        shareLink: () => {
            const href = typeof window === 'undefined' ? 'http://localhost/' : window.location.href;
            return buildShareUrl(get().config, href);
        },

        resetLab: () => {
            const config = freeLabDefaultConfig();
            if (commit(config)) {
                set({
                    selectedBodyId: config.bodies[0]?.id ?? null,
                    selectedSpringId: null,
                    tools: defaultTools,
                    ignoredPaths: []
                });
                syncRuntime({ tools: defaultTools });
            }
        },

        dismissNotice: () => set({ notice: null }),

        notifyAdjusted: message => {
            pendingAdjustment = message;
            set({ notice: { kind: 'info', message } });
        },

        fitContent: () => {
            const state = get();
            installSimulation(state.config, { solver: state.solver, substeps: state.substeps }, true);
            set({ notice: null });
        }
    };
});
