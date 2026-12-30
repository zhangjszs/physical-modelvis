import type { ValidationResult, Vector2D } from '../types/common.js';
import type { ChartSeries, TrajectoryPoint } from '../types/result.js';
import type { SolverKind } from '../types/solver.js';

/**
 * WP07 增量 2 — `ExperimentDefinition` 契约（八层分离）
 *
 * 背景：现有 123 个实验把"物理模型 + 求解 + 图表 + 渲染 + 导学"压在一个模型类与
 * 一个场景对象里，模型类同时承担了参数解析、公式求值、教学文案。要做"自由实验台"
 * （学生自己搭物体、加弹簧、开重力、换算法），必须先把关注点拆开，否则每加一种
 * 器材就要改一遍模型注册表与场景路由。
 *
 * 本契约**旁挂新增**，不改写任何既有类型：
 *
 * | 层 | 本文件类型 | 单一职责 | 不做什么 |
 * | --- | --- | --- | --- |
 * | Experiment | {@link ExperimentDefinition} / {@link ExperimentMeta} | 把八层绑成一个可寻址、可版本化的实验 | 不含物理公式 |
 * | PhysicalModel | {@link PhysicalModelDescriptor} | 声明状态量、自由度、参数、不变量 | 不执行求解 |
 * | Config | {@link ConfigCodec} | 参数 JSON 保存/恢复、校验、哈希 | 不碰数值 |
 * | Solver | {@link SolverBinding} | 算法可用性判定 + 求解 + 独立参考解 | 不碰渲染 |
 * | SimulationResult | {@link ExperimentSimulation} | 求解输出（逐体轨迹/图表/事件/诊断） | 不改 `SimulationResult` |
 * | Playback | {@link PlaybackDescriptor} / {@link PlaybackController} | 时间轴推进与取帧（纯逻辑） | 不画图 |
 * | Rendering | {@link RenderingAdapter} | 把配置+结果转成与框架无关的图元 | 不含 React/Canvas |
 * | Measurement | {@link MeasurementSystem} | 测量工具与读数 | 不改变轨迹 |
 * | Teaching | {@link TeachingContent} | 目标/易错点/追问/检查点 | 不参与计算 |
 *
 * 分层理由（写代码时最容易跨越的边界）：
 *   1. **Solver 不知道 Rendering**：换算法后画面必须仍然能画，故渲染只吃
 *      `ExperimentSimulation`，不吃 solver 内部状态；这也是"切换 solver 后
 *      图表/读数仍然可信"的结构性保证 —— 见 5.2 的独立参考解口径。
 *   2. **Measurement 只读**：测量工具是 `(config, simulation, t) → 读数` 的纯函数，
 *      不允许回写轨迹，否则"读数与轨迹打架"这类缺陷无法在类型层排除。
 *   3. **Playback 不积分**：回放只做时间轴与采样，重算必须显式走 `solver.solve`，
 *      避免"拖时间轴把物理也拖变了"。
 *   4. **SimulationResult 层只读既有契约**：`meta.solver` 仍取
 *      `'analytical' | 'numerical'` 二元标签（{@link ExperimentResultMapping.solverLabel}），
 *      `trajectories` 仍是 `TrajectoryPoint[][]`（{@link toSimulationResultParts}）。
 *      要给自由实验台新增 `ModelType` 会改动既有注册表，因此**有意不做** —— 自由实验台
 *      不是第 115 个模型，而是一条平行通道（与 `physics/composition.ts` 同构）。
 */

/** 契约版本号 —— 破坏性调整八层结构时必须递增，配置层版本单独走 `ConfigCodec.schemaVersion` */
export const EXPERIMENT_CONTRACT_VERSION = 'experiment-definition/1';

/** 实验标识与教学归属（Experiment 层的元数据部分） */
export interface ExperimentMeta {
    /** 稳定标识，用于存档/分享链接；不得随内容变化 */
    readonly id: string;
    /** 内容版本（改配置 schema 语义时递增） */
    readonly version: string;
    readonly title: string;
    readonly subtitle?: string;
    /** 学科板块，如 `mechanics` */
    readonly domain: string;
    /** 教材定位，如 `必修一 第四章` */
    readonly textbook?: string;
    readonly tags: readonly string[];
}

/** 参数面板用的参数规格（与 `ParameterSpec` 同口径：范围 + 单位 + 默认值） */
export interface ExperimentParameterSpec {
    /** 配置内路径，如 `bodies[0].mass`；面板按路径回写 */
    readonly path: string;
    readonly label: string;
    readonly unit: string;
    readonly defaultValue: number | boolean;
    readonly min?: number;
    readonly max?: number;
    /** 下界开区间（物理上不可取 0 的量，如质量、刚度） */
    readonly exclusiveMin?: boolean;
    /** 滑杆步长（仅 UI 用，不参与校验） */
    readonly step?: number;
}

/**
 * 不变量声明（PhysicalModel 层）。
 *
 * `kind` 说明该量在本实验里"该不该守恒"，而不是"算出来守恒不守恒"：
 *   - `conserved`：任何合法配置下都必须守恒（如无外力方向上的动量）；
 *   - `dissipative`：预期不守恒，偏差本身就是教学对象（摩擦、阻尼）；
 *   - `conditional`：只在无耗散配置下守恒（自由实验台的可变配置决定了它必须按配置判定）。
 */
export interface ExperimentInvariant {
    readonly name: string;
    readonly unit: string;
    readonly law: string;
    readonly kind: 'conserved' | 'dissipative' | 'conditional';
    /** 相对容差（相对初值量级），诊断层按 `tolerance × max(1,|初值|)` 判定 */
    readonly tolerance: number;
}

/** 物理模型层：只声明"这是什么系统"，不执行任何求解 */
export interface PhysicalModelDescriptor {
    /** 模型标识，与 `ModelType` **无关**（自由实验台不注册进模型表） */
    readonly modelId: string;
    readonly version: string;
    /** 主方程（教学展示用），如 `m·a = ΣF` */
    readonly equation: string;
    readonly stateVariables: readonly {
        readonly name: string;
        readonly symbol: string;
        readonly unit: string;
        readonly description: string;
    }[];
    /** 总自由度（各体自由度之和，扣除约束） */
    readonly degreesOfFreedom: number;
    readonly parameters: readonly ExperimentParameterSpec[];
    readonly invariants: readonly ExperimentInvariant[];
    readonly notes?: string;
}

/** 配置层：JSON 保存/恢复 + 校验 + 稳定哈希，全部纯函数 */
/**
 * 未知字段策略 —— 配置 JSON 里出现"模型没有建模的字段"时怎么办。
 *
 * 为什么必须显式规定：保存/恢复要跨版本、跨设备，调用方很容易把上一版的残留字段
 * 或自己 UI 的私有字段一起塞进来。两种处理都比"静默丢弃"好：
 *   - `reject`（默认，严格）：拒绝并抛 `ExperimentConfigError`，一次列出全部未知
 *     字段路径。宁可让用户看到"这个字段没人认识"，也不要让一份配置带着无效字段
 *     跑出"看起来对、其实少了东西"的结果。
 *   - `ignore`（显式宽松）：忽略未知字段，但把被丢弃的路径**原样报出**
 *     （{@link ConfigReadOptions} → 调用方转成告警），不允许静默丢数据。
 */
export type UnknownFieldPolicy = 'reject' | 'ignore';

/** 配置读入选项（`ConfigCodec.normalize` / `deserialize` 的第二个参数） */
export interface ConfigReadOptions {
    /** 未知字段策略，默认 `reject` */
    readonly unknownFields?: UnknownFieldPolicy;
}

export interface ConfigCodec<C> {
    /** 配置结构版本；与当前代码不匹配时 `deserialize` 报错而不是静默丢字段 */
    readonly schemaVersion: number;
    /** 可序列化的 JSON Schema 片段（供外部编辑器/文档生成，不参与运行期校验） */
    readonly jsonSchema: Readonly<Record<string, unknown>>;
    /** 合法默认配置（每次调用返回新对象，避免共享可变引用） */
    readonly defaults: () => C;
    /** 结构/范围校验（不抛错，供参数面板实时反馈） */
    readonly validate: (config: C) => ValidationResult;
    /** 补默认值 + 校验 + 未知字段策略；非法则抛 `ExperimentConfigError`（一次性带全部问题） */
    readonly normalize: (input: unknown, options?: ConfigReadOptions) => C;
    /** 规范化后按稳定键序序列化为 JSON 文本 */
    readonly serialize: (config: C) => string;
    /** 从 JSON 文本恢复（抛 `ExperimentConfigError`），用于"保存/载入实验" */
    readonly deserialize: (json: string, options?: ConfigReadOptions) => C;
    /**
     * 配置指纹。
     *
     * **作用边界（勿误用）**：这是对**已建模字段**做稳定键序序列化后的变更检测，
     * 用于"同配置恒等 / 配置变了就变"以及存档去重。它**不是签名**：无密钥、可被
     * 任意构造碰撞，**不能**用于鉴权、防篡改或校验来源。未建模字段不参与指纹。
     */
    readonly hash: (config: C) => string;
}

/** 单条轨迹（SimulationResult 层的按体分片） */
export interface ExperimentTrack {
    readonly bodyId: string;
    readonly points: readonly TrajectoryPoint[];
}

/** 离散事件（碰撞 / 触地 / 静止 / 约束），时间精度由求解器决定并写进 `resolution` */
export interface ExperimentEvent {
    readonly t: number;
    readonly kind: 'collision' | 'ground-contact' | 'rest' | 'constraint';
    readonly bodyIds: readonly string[];
    readonly description: string;
    /** 事件时的量化指标（冲量、法向速度、摩擦功 …），键名稳定 */
    readonly data?: Readonly<Record<string, number>>;
    /** 事件时间的数值分辨率（解析解为 0，数值解为内部步长 h） */
    readonly resolution: number;
}

/** 守恒量诊断（复用 `SimulationResult` 同口径字段，便于渲染层直接展示） */
export interface ExperimentConservedQuantity {
    readonly name: string;
    readonly law: string;
    readonly initialValue: number;
    readonly finalValue: number;
    readonly maxDeviation: number;
    readonly tolerance: number;
    readonly conserved: boolean;
    readonly unit: string;
    readonly kind: ExperimentInvariant['kind'];
}

/** 诊断层：守恒量 + 能量/动量漂移 + 数值合法性 */
export interface ExperimentDiagnostics {
    readonly conservedQuantities: readonly ExperimentConservedQuantity[];
    readonly energy: {
        readonly initial: number;
        readonly final: number;
        readonly maxDrift: number;
        /** 配置是否含耗散（阻尼/摩擦/非弹性碰撞）；true 时能量下降是预期行为 */
        readonly dissipative: boolean;
    };
    readonly momentum: {
        readonly initial: Vector2D;
        readonly final: Vector2D;
        readonly maxDrift: number;
    };
    readonly withinRange: boolean;
    readonly warnings: readonly string[];
}

/**
 * SimulationResult 层：自由实验台的求解输出。
 *
 * **有意不实现 `SimulationResult` 接口**：后者的 `meta.model` 是 `ModelType` 字面量联合，
 * 把自由实验台塞进去就得往 `ModelType` 加值（改动既有契约 + 影响 114 条能力表记录）。
 * 需要与既有渲染/图表通道对接时走 {@link toSimulationResultParts}，只借用字段结构。
 */
export interface ExperimentSimulation {
    readonly meta: {
        readonly experimentId: string;
        readonly experimentVersion: string;
        readonly contractVersion: string;
        /** 实际执行算法（算法族，粒度比 `SimulationResult.meta.solver` 细） */
        readonly solver: SolverKind;
        readonly requestedSolver: SolverKind;
        readonly substeps: number;
        readonly configHash: string;
        readonly duration: number;
        readonly sampleCount: number;
        readonly dt: number;
        readonly computationTime: number;
        readonly timestamp: string;
    };
    readonly tracks: readonly ExperimentTrack[];
    /** 图表（键沿用既有 `ChartKey` 词汇：x_t / y_t / v_t / a_t / energy_t / ke_t / pe_t / p_t …） */
    readonly charts: Readonly<Record<string, ChartSeries>>;
    readonly events: readonly ExperimentEvent[];
    readonly diagnostics: ExperimentDiagnostics;
    readonly warnings: readonly string[];
    readonly errors: readonly string[];
}

/** 求解请求（可复现性：`timestamp` 显式传入时结果完全可重放） */
export interface SolverRunRequest {
    /** 算法族；省略用 `SolverBinding.defaultKind` */
    readonly solver?: SolverKind;
    /** 每个输出间隔内的内部子步数（仅数值算法生效，默认 1） */
    readonly substeps?: number;
    /** 固定时间戳（写进 `meta.timestamp`），缺省用当前时刻 */
    readonly timestamp?: string;
}

/** 算法可用性判定结果 */
export interface SolverAvailability {
    readonly available: boolean;
    /** 不可用理由（直接进 `SolverUnavailableError`，必须是物理/适用条件，不是"没实现"） */
    readonly reason?: string;
    /** 可用时命中的解析/数值分支名，便于报告与调试 */
    readonly branch?: string;
}

/** 求解层：算法可用性 + 求解 + **独立**参考解 */
export interface SolverBinding<C> {
    /** 本实验支持的算法族（不在此列的算法一律 `SolverUnavailableError`） */
    readonly kinds: readonly SolverKind[];
    readonly defaultKind: SolverKind;
    readonly availability: (config: C, kind: SolverKind) => SolverAvailability;
    readonly solve: (config: C, request?: SolverRunRequest) => ExperimentSimulation;
    /**
     * 独立参考解（仅解析闭式）。误差对比 API 只用它当基准 ——
     * **禁止**用被测数值解自己生成预期值（否则误差恒为 0，"精度对比"就是自证）。
     * 配置不满足解析条件时返回 `null`（并在 `availability` 里给出理由）。
     */
    readonly reference: (config: C) => ExperimentSimulation | null;
}

/** 结果映射层：声明如何与既有 `SimulationResult` 对接（不改契约，只做投影说明） */
export interface ExperimentResultMapping {
    /** 逐体轨迹 → `SimulationResult.trajectories`（同序） */
    readonly trajectoryTracks: 'per-body';
    /** 本实验可能产出的图表键（⊆ 既有 `ChartKey` 词汇） */
    readonly chartKeys: readonly string[];
    /** 算法族 → 既有二元标签 `meta.solver` */
    readonly solverLabel: (kind: SolverKind) => 'analytical' | 'numerical';
    readonly notes: string;
}

/** 回放层：时间轴状态（纯值，便于存档与序列化） */
export interface PlaybackState {
    readonly time: number;
    readonly playing: boolean;
    readonly speed: number;
    readonly loop: boolean;
    /** 到达末尾且未循环 */
    readonly finished: boolean;
}

/** 回放层：某一时刻的画面数据（不含绘制） */
export interface PlaybackFrame {
    readonly time: number;
    /** 0..1 进度 */
    readonly progress: number;
    readonly bodies: readonly {
        readonly bodyId: string;
        readonly position: Vector2D;
        readonly velocity: Vector2D;
    }[];
}

export interface PlaybackOptions {
    readonly fps?: number;
    readonly speed?: number;
    readonly loop?: boolean;
    readonly startTime?: number;
}

/**
 * 回放控制器（PlaybackController 层）。
 *
 * 全部方法返回新的 `PlaybackState`（不可变 + 可断言），时间一律夹在 `[0, duration]`。
 * `tick` 的参数是**墙钟**秒数，内部乘 `speed`；`frame()` 按当前时间在轨迹上线性插值。
 */
export interface PlaybackController {
    readonly duration: number;
    readonly state: PlaybackState;
    play(): PlaybackState;
    pause(): PlaybackState;
    toggle(): PlaybackState;
    seek(time: number): PlaybackState;
    setSpeed(speed: number): PlaybackState;
    tick(wallClockDt: number): PlaybackState;
    frame(): PlaybackFrame;
    /** 按固定帧率导出整段帧序列（离线渲染/录屏用，纯函数） */
    frames(fps: number): readonly PlaybackFrame[];
}

/** 回放层：能力声明 + 工厂 */
export interface PlaybackDescriptor<C = unknown> {
    readonly defaultFps: number;
    readonly fpsOptions: readonly number[];
    readonly speedOptions: readonly number[];
    readonly loop: boolean;
    /** 需要 config 是因为取帧要按体插值（质量等元信息来自配置，不来自结果） */
    readonly create: (config: C, simulation: ExperimentSimulation, options?: PlaybackOptions) => PlaybackController;
}

/** 渲染图元（与框架无关的纯数据；Canvas/Three/React 各自解释） */
export type RenderPrimitive =
    | {
          readonly kind: 'circle';
          readonly id: string;
          readonly center: Vector2D;
          readonly radius: number;
          readonly style: RenderStyle;
      }
    | {
          readonly kind: 'line';
          readonly id: string;
          readonly from: Vector2D;
          readonly to: Vector2D;
          readonly style: RenderStyle;
      }
    | {
          readonly kind: 'polyline';
          readonly id: string;
          readonly points: readonly Vector2D[];
          readonly style: RenderStyle;
      }
    | {
          readonly kind: 'arrow';
          readonly id: string;
          readonly from: Vector2D;
          readonly to: Vector2D;
          readonly label?: string;
          readonly style: RenderStyle;
      }
    | {
          readonly kind: 'text';
          readonly id: string;
          readonly at: Vector2D;
          readonly text: string;
          readonly style: RenderStyle;
      }
    | {
          readonly kind: 'marker';
          readonly id: string;
          readonly at: Vector2D;
          readonly label: string;
          readonly style: RenderStyle;
      };

/** 样式令牌：渲染层只认语义角色，具体颜色/线宽由主题决定 */
export interface RenderStyle {
    readonly role: 'body' | 'ground' | 'spring' | 'force' | 'guide' | 'measure' | 'label';
    readonly color: string;
    readonly dashed?: boolean;
    readonly lineWidth?: number;
}

/** 场景描述：静态几何 + 当前帧动态图元 */
export interface RenderScene {
    readonly viewport: { readonly minX: number; readonly maxX: number; readonly minY: number; readonly maxY: number };
    readonly geometry: readonly RenderPrimitive[];
    readonly dynamic: readonly RenderPrimitive[];
}

/** 渲染适配层：把 (config, simulation, frame) 投影成图元，不做任何绘制 */
export interface RenderingAdapter<C> {
    readonly id: string;
    readonly contractVersion: string;
    readonly coordinateSystem: 'cartesian-y-up';
    readonly entities: readonly { readonly kind: string; readonly description: string }[];
    readonly buildScene: (config: C, simulation: ExperimentSimulation, frame?: PlaybackFrame) => RenderScene;
}

/** 一条测量读数 */
export interface MeasurementValue {
    readonly quantity: string;
    readonly label: string;
    readonly symbol?: string;
    readonly value: number;
    readonly unit: string;
    readonly time: number;
    readonly bodyId?: string;
}

/** 测量工具的求值上下文（只读） */
export interface MeasurementContext<C> {
    readonly config: C;
    readonly simulation: ExperimentSimulation;
    readonly time: number;
    /** 该时刻各体的插值状态（由测量层统一提供，工具不自行插值） */
    readonly bodies: readonly {
        readonly bodyId: string;
        readonly mass: number;
        readonly position: Vector2D;
        readonly velocity: Vector2D;
    }[];
}

/** 测量工具：纯函数，禁止回写轨迹 */
export interface MeasurementTool<C> {
    readonly id: string;
    readonly label: string;
    readonly unit: string;
    readonly description: string;
    readonly read: (ctx: MeasurementContext<C>) => readonly MeasurementValue[];
}

/** 测量系统层 */
export interface MeasurementSystem<C> {
    readonly tools: readonly MeasurementTool<C>[];
    /** 默认摆上实验台的工具 id（UI 未落地前供文档与测试使用） */
    readonly defaults: readonly string[];
    readonly measure: (
        config: C,
        simulation: ExperimentSimulation,
        time: number,
        toolIds?: readonly string[]
    ) => readonly MeasurementValue[];
}

/** 教学层：目标 / 关键结论 / 易错点 / 追问 / 检查点 */
export interface TeachingContent {
    readonly objectives: readonly string[];
    readonly keyIdeas: readonly { readonly title: string; readonly body: string; readonly formula?: string }[];
    readonly misconceptions: readonly { readonly claim: string; readonly correction: string }[];
    readonly prompts: readonly string[];
    readonly checkpoints: readonly { readonly t: number; readonly question: string; readonly answer: string }[];
    readonly extensions: readonly string[];
}

/** Experiment 层：把八层绑成一个可版本化、可存档、可求解的实验 */
export interface ExperimentDefinition<C = unknown> {
    readonly contractVersion: string;
    readonly meta: ExperimentMeta;
    readonly config: ConfigCodec<C>;
    readonly model: PhysicalModelDescriptor;
    readonly solver: SolverBinding<C>;
    readonly result: ExperimentResultMapping;
    readonly playback: PlaybackDescriptor<C>;
    readonly rendering: RenderingAdapter<C>;
    readonly measurement: MeasurementSystem<C>;
    readonly teaching: TeachingContent;
}
