import type { ModelType } from './problem.js';

/**
 * WP07 — 求解器种类声明（SolverKind）
 *
 * 这是**引擎层**对"一个模型可以用哪一类数值/解析方法求解"的显式声明，
 * 与 `SimulationResult.meta.solver` 的二元标签（`'analytical' | 'numerical'`）
 * 分工不同：
 *
 *   - `SolverKind` 描述**算法族**，粒度到"用什么递推/用什么公式"，供路由、
 *     能力表、切换 API 与后续增量（显式求解器选择 UI）使用。
 *   - `meta.solver` 是**既有对外契约**，123 个实验与渲染层都在读，本增量
 *     **不扩大也不改写**它；每个模型在 {@link SolverCapability.metaLabel}
 *     中声明它在该字段上的既有取值，测试据此锁定契约。
 *
 * 新增 kind 必须同时：① 在 {@link SOLVER_KINDS} 登记；② 在能力表中为每个
 * 模型给出"可用"或"禁用理由"。`capabilities.test.ts` 会枚举全部模型 × 全部
 * kind 检查这条不变量，禁止出现"没声明也没理由"的空白。
 */
export type SolverKind =
    /** 闭式解析解：每个采样点由公式直接求值，无跨步递推 */
    | 'analytical'
    /** Boris leapfrog：带电粒子在 (E, B) 中的标准推进器（2D 特化或 physics/boris3d 3D 通道） */
    | 'boris'
    /** 显式欧拉：一阶，仅作对照/教学误差演示，不用于精度敏感场景 */
    | 'euler'
    /** 固定步长四阶 Runge–Kutta */
    | 'rk4'
    /** 自适应步长/自适应采样（按误差或按曲率、波长加密） */
    | 'adaptive'
    /** 辛积分（leapfrog / velocity-Verlet 形式，长时能量不漂移） */
    | 'symplectic'
    /** 位置式 Verlet（约束/多体近邻体系） */
    | 'verlet'
    /** 离散事件 / 随机过程驱动（事件推进而非固定时间步） */
    | 'discrete-event';

/** 全部 SolverKind — 能力表覆盖性测试遍历此列表。 */
export const SOLVER_KINDS: readonly SolverKind[] = [
    'analytical',
    'boris',
    'euler',
    'rk4',
    'adaptive',
    'symplectic',
    'verlet',
    'discrete-event'
];

/**
 * 模型的状态表示类别 — 决定"哪些 kind 在原理上可套用"。
 *
 * 这是禁用理由的**生成依据**：能力表里没显式写出禁用理由的 (模型, kind)
 * 组合，会按本类别回退到一条可读的类别级理由，从而保证任何组合都有理由，
 * 而不是靠人肉穷举 114 × 8 条文案。
 */
export type DiscretizationClass =
    /** 无时间演化：只产出参数扫描 / 静态示意图 / 传感器读数（无 y′ 可推进） */
    | 'static-scan'
    /** 有轨迹，但每个采样点都是闭式公式（解析解），不存在逼近误差 */
    | 'closed-form'
    /** 一维/二维常微分方程，右端函数可显式写出（可套通用步进积分器） */
    | 'ode-explicit'
    /** 带电粒子在电磁场中的推进（专属 Boris 结构，通用 RK4 会破坏回旋半径） */
    | 'particle-em'
    /** 随机过程 / 离散事件驱动（无确定性右端函数） */
    | 'stochastic-event'
    /** 约束动力学或多体近邻，需要保结构积分（Verlet/辛） */
    | 'constrained-dynamics'
    /** 空间场线追踪：沿弧长参数（不是时间）积分，主结果仍是解析场 */
    | 'field-trace';

/**
 * 单个模型的求解能力声明。
 *
 * 契约不变量（见 capabilities.test.ts）：
 *   1. `native` 非空，`available` 非空且以 `native[0]` 开头；
 *   2. `disabled` 的键不得出现在 `available` / `planned` 中（否则自相矛盾）；
 *   3. 对 `SOLVER_KINDS` 里的每个 kind，要么在 `available`，要么能取到非空禁用理由；
 *   4. `MODEL_SOLVER_ROUTES[model] === native[0]`（路由与能力表单一真源）。
 */
export interface SolverCapability {
    /** 模型类型标识（与 `ModelType` 一致） */
    readonly model: ModelType;
    /**
     * 现有 `solveProblem(problem)` 路径**可能**实际执行的算法。
     *
     * 绝大多数模型只有 1 个取值；`em-combined-field` 按 problem 在
     * `boris` 与 `analytical` 之间二选一，故有两个取值。
     */
    readonly native: readonly SolverKind[];
    /**
     * `native` 在既有 `SimulationResult.meta.solver` 上的取值。
     * `'computed'` 表示随 problem 变化（当前仅 em-combined-field）。
     */
    readonly metaLabel: 'analytical' | 'numerical' | 'computed';
    /** 允许通过 `solveProblem(problem, { solver })` 显式选择的算法（含 `native[0]`） */
    readonly available: readonly SolverKind[];
    /** 建议后续增量启用的算法 —— 本增量**不可选**，仅记录迁移路线 */
    readonly planned: readonly SolverKind[];
    /** 显式禁用理由 —— 只登记"看起来能套但不该套"的组合 */
    readonly disabled: Readonly<Partial<Record<SolverKind, string>>>;
    /** 状态表示类别（禁用理由的类别级回退依据） */
    readonly discretization: DiscretizationClass;
    /** 迁移理由：为什么原生路径是这类算法（写进迁移清单） */
    readonly rationale: string;
    /** 附加说明：子算法、口径差异、历史标签等 */
    readonly notes?: string;
}
