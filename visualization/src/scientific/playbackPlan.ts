import type { SimulationResult } from 'physics-core';
import {
    configuredDemoDuration,
    getPlaybackDuration,
    MIN_PLAYABLE_DURATION_S,
    getTotalDuration
} from '../utils/frameUtils';

/**
 * 播放计划 — 时间轴长度的唯一真源。
 *
 * 每个 `SimulationResult` 在写入 store 时解析一次计划, 之后控件、画布、3D 舞台、
 * 测量工具箱与图表都读同一份 `durationS` / `sampleTimesS`, 不再各自从
 * `trajectories` 或 `parameters` 二次推导。
 *
 * A–E 分类:
 *   - `trajectory` 引擎轨迹驱动: 轨迹末点即物理时间轴末点。
 *   - `event`      含离散事件(碰撞): 轨迹时间戳并上事件时刻, 单步可停在事件上。
 *   - `demo`       无物理时间轴的示意场景: 用配置时长或教学演示时长, 读数标注"教学演示"。
 *   - `recorded`   录制回放(单摆 CSV 示例): 由录制源提供采样时刻, 计划只描述可播放性。
 *   - `static`     静态示意: 不提供播放, 控件禁用并说明调参更新。
 */
export type PlaybackKind = 'trajectory' | 'event' | 'demo' | 'recorded' | 'static';

/**
 * 时间轴口径 — 决定读数是「物理时间」还是「教学演示时间」。
 *
 * WP02 审计发现同屏两套时长口径: 水波/全息的引擎时间轴远长于控件演示时长,
 * 玻尔/油膜的引擎时长为 0 而控件套用 6 s 常量, 卫星轨道则是 7200 s 真实物理时长。
 * 这里把口径写进数据面, 控件与画布读同一字段并显式标注, 不篡改任何物理量。
 */
export type PlaybackAxisKind = 'physical' | 'demonstration' | 'none';

/**
 * 场景能力声明 — 控件据此后隐藏/禁用无意义的交互。
 *
 * 命名沿用播放计划/注册表既有语义: 能力是**声明式**的, 由计划推导一次,
 * 控件不再各自用 `duration>0`、`kind==='static'` 之类的隐式条件猜测。
 */
export interface PlaybackCapabilities {
    /** 提供播放/暂停语义 */
    readonly supportsPlayback: boolean;
    /** 暂停后状态稳定 (可停在任意采样点上) */
    readonly supportsPause: boolean;
    /** 「前进一步/后退一步」推进一个定义明确的步长 */
    readonly supportsStep: boolean;
    /** 时间轴可拖动 */
    readonly supportsTimeline: boolean;
    /** 参数改变后可重新求解并同步时间轴/画面 */
    readonly supportsParameterSweep: boolean;
    /** 可重置到初始状态 */
    readonly supportsReset: boolean;
}

const NO_CAPABILITIES: PlaybackCapabilities = Object.freeze({
    supportsPlayback: false,
    supportsPause: false,
    supportsStep: false,
    supportsTimeline: false,
    supportsParameterSweep: true,
    supportsReset: false
});

const FULL_CAPABILITIES: PlaybackCapabilities = Object.freeze({
    supportsPlayback: true,
    supportsPause: true,
    supportsStep: true,
    supportsTimeline: true,
    supportsParameterSweep: true,
    supportsReset: true
});

/** 录制回放: 采样时刻由录制源提供, 缺测窗口不可单步跨越。 */
const RECORDED_CAPABILITIES: PlaybackCapabilities = Object.freeze({
    supportsPlayback: true,
    supportsPause: true,
    supportsStep: false,
    supportsTimeline: true,
    supportsParameterSweep: false,
    supportsReset: true
});

export interface PlaybackPlan {
    readonly kind: PlaybackKind;
    /** 时间轴末点(秒); `static` 为 0。 */
    readonly durationS: number;
    /** 时间轴采样时刻(升序, 首元素为起点); `static` 为空。 */
    readonly sampleTimesS: readonly number[];
    /** 是否提供播放语义。 */
    readonly playable: boolean;
    /** 时间轴口径: 物理时间 / 教学演示 / 无时间过程。 */
    readonly axisKind: PlaybackAxisKind;
    /** 口径说明 (含时长与人读换算), 供控件 tooltip 与画布标注共用。 */
    readonly axisNote: string;
    /** 能力声明: 控件按此启用/禁用交互。 */
    readonly capabilities: PlaybackCapabilities;
}

/** 单步步长 (秒): 相邻采样时刻的中位间隔, 供读数与测试说明"一步是什么"。 */
export function planStepSeconds(plan: PlaybackPlan | null | undefined): number {
    if (!plan || plan.sampleTimesS.length < 2) return 0;
    const diffs: number[] = [];
    for (let i = 1; i < plan.sampleTimesS.length; i++) {
        const d = plan.sampleTimesS[i]! - plan.sampleTimesS[i - 1]!;
        if (d > 0) diffs.push(d);
    }
    if (diffs.length === 0) return 0;
    diffs.sort((a, b) => a - b);
    return diffs[Math.floor(diffs.length / 2)]!;
}

/**
 * 教学演示轴场景 → 口径说明。
 *
 * - `force-composition`: 伪轨迹的 t 是扫描变量 (θ=0°→180°), 时长参数也写着演示轴;
 * - `alpha-scattering`: 引擎按 `duration` 生成**示意径迹**的播放时刻, 既不是
 *   α 粒子的实际飞行时间, 也不是能量/角度扫描; 读数与分母都用演示秒, 但不能
 *   在控件上标成「物理时间轴: 引擎求解时长」。
 *
 * 其它场景的轨迹 t 就是物理时间, 不进这张表。
 */
const DEMONSTRATION_NOTES: Record<string, (durationS: number) => string> = {
    'force-composition': durationS => `教学演示轴: 扫描时长 ${durationS.toFixed(2)} s, 不对应物理时刻`,
    'alpha-scattering': durationS => `教学演示轴: 示意径迹播放时长 ${durationS.toFixed(2)} s, 不对应 α 粒子实际飞行时间`
};

const DEMONSTRATION_SCENES = new Set(Object.keys(DEMONSTRATION_NOTES));

/** 静态示意场景: 画面随参数更新, 但没有可播放的时间过程。 */
const STATIC_SCENES = new Set(['oil-film', 'electron-diffraction', 'bohr']);

/** 含离散事件的模型: 事件时刻要并进时间轴, 否则单步会跨过碰撞。 */
const EVENT_MODELS = new Set(['collision-elastic', 'collision-inelastic']);

export interface PlaybackState {
    currentScene: string;
    parameters: Record<string, number>;
}

const EMPTY_PLAN: PlaybackPlan = Object.freeze({
    kind: 'static' as const,
    durationS: 0,
    sampleTimesS: Object.freeze([]) as readonly number[],
    playable: false,
    axisKind: 'none' as const,
    axisNote: '静态示意: 画面随参数更新, 没有可播放的时间过程',
    capabilities: NO_CAPABILITIES
});

/** 物理时长的口径说明 (含人读换算), 例如「T = 7200.00 s ≈ 2.00 h」。 */
function physicalAxisNote(durationS: number): string {
    const human =
        durationS >= 3600
            ? ` ≈ ${(durationS / 3600).toFixed(2)} h`
            : durationS >= 120
              ? ` ≈ ${(durationS / 60).toFixed(1)} min`
              : '';
    return `物理时间轴: 引擎求解时长 T = ${durationS.toFixed(2)} s${human}`;
}

/** 教学演示轴的口径说明: 明确它不对应物理时间。 */
function demonstrationAxisNote(durationS: number, fromParameter: boolean): string {
    return fromParameter
        ? `教学演示轴: 时长 ${durationS.toFixed(2)} s 由场景参数控制, 不对应物理时刻`
        : `教学演示轴: 引擎只输出静态占位点, 使用 ${durationS.toFixed(2)} s 演示时长, 不对应物理时刻`;
}

/**
 * 录制回放: 采样时刻由录制源提供(含缺测窗口), 计划只记录可播放性与窗口末点,
 * 供控件与读数使用同一总时长。
 */
export function recordedPlaybackPlan(durationS: number): PlaybackPlan {
    const total = Number.isFinite(durationS) && durationS > 0 ? durationS : 0;
    return Object.freeze({
        kind: 'recorded' as const,
        durationS: total,
        sampleTimesS: Object.freeze([]) as readonly number[],
        playable: total > 0,
        axisKind: 'physical' as const,
        axisNote: '录制数据时间轴: 采样来自实测 CSV, 空段表示无观测',
        capabilities: RECORDED_CAPABILITIES
    });
}

const plans = new WeakMap<SimulationResult, PlaybackPlan>();

/** 把计划写入结果元数据(按结果身份索引), 返回同一计划供调用方复用。 */
export function attachPlaybackPlan(result: SimulationResult, plan: PlaybackPlan): PlaybackPlan {
    plans.set(result, plan);
    return plan;
}

/** 读取结果元数据里的播放计划; 未解析过时返回 undefined(不在这里二次推导)。 */
export function getPlaybackPlan(result: SimulationResult | null | undefined): PlaybackPlan | undefined {
    return result ? plans.get(result) : undefined;
}

/**
 * 轨迹时间戳(全部轨迹) + 事件时刻, 保证严格升序。
 *
 * 播放轴只使用 `t >= 0` 的部分: 部分模型带负相位时间(如机械波从 -1 s 起算),
 * 而控件下限为 0, 负起点会让播放看起来停在 0。起点缺失时补 0, 与旧行为一致。
 */
function trajectorySamples(result: SimulationResult, eventTimeS: number | undefined): number[] {
    const times: number[] = [];
    for (const track of result.trajectories) {
        for (const point of track) {
            if (Number.isFinite(point.t) && point.t >= 0) times.push(point.t);
        }
    }
    if (eventTimeS !== undefined && Number.isFinite(eventTimeS) && eventTimeS >= 0) times.push(eventTimeS);
    times.sort((a, b) => a - b);
    const unique: number[] = [];
    for (const time of times) {
        if (unique.length === 0 || time > unique.at(-1)!) unique.push(time);
    }
    if (unique.length > 0 && unique[0]! > 0) unique.unshift(0);
    return unique;
}

/** 演示时间轴: 均匀采样, 首个采样固定为 0。 */
function demoSamples(durationS: number, count = 120): number[] {
    const times: number[] = [];
    for (let i = 0; i <= count; i++) times.push((durationS * i) / count);
    return times;
}

/**
 * 解析播放计划 — 时长的唯一计算入口。
 *
 * 时长仍由 `getPlaybackDuration` 决定(引擎末点 / 配置演示时长 / 教学演示常量),
 * 但只在这里调用一次, 之后所有消费者读计划, 不再各自推导。
 */
export function resolvePlaybackPlan(result: SimulationResult, state: PlaybackState): PlaybackPlan {
    if (STATIC_SCENES.has(state.currentScene)) return EMPTY_PLAN;

    const durationS = getPlaybackDuration(result.trajectories, state);
    if (!Number.isFinite(durationS) || durationS <= 0) return EMPTY_PLAN;

    const engineTotal = getTotalDuration(result.trajectories);
    const demo = configuredDemoDuration(state);
    const eventTimeS =
        result.meta?.model && EVENT_MODELS.has(result.meta.model)
            ? result.diagnostics?.maxValues['collisionTime']
            : undefined;
    const kind: PlaybackKind =
        engineTotal >= MIN_PLAYABLE_DURATION_S && demo === undefined
            ? eventTimeS !== undefined
                ? 'event'
                : 'trajectory'
            : 'demo';
    const sampleTimesS =
        kind === 'trajectory' || kind === 'event' ? trajectorySamples(result, eventTimeS) : demoSamples(durationS);
    // 单点轨迹没有可细分的物理时间轴: 保留演示时间轴, 而不是把控件判成不可播放。
    const resolvedSamples = sampleTimesS.length >= 2 ? sampleTimesS : demoSamples(durationS);
    const isPhysical = kind === 'trajectory' || kind === 'event';
    const demonstrationScene = DEMONSTRATION_SCENES.has(state.currentScene);
    const axisKind = isPhysical && !demonstrationScene ? ('physical' as const) : ('demonstration' as const);
    return Object.freeze({
        kind,
        durationS,
        sampleTimesS: Object.freeze(resolvedSamples),
        playable: true,
        axisKind,
        axisNote:
            axisKind === 'physical'
                ? physicalAxisNote(durationS)
                : (DEMONSTRATION_NOTES[state.currentScene]?.(durationS) ??
                  demonstrationAxisNote(durationS, demo !== undefined)),
        capabilities: FULL_CAPABILITIES
    });
}
