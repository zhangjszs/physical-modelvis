import type { PhysicsProblem } from '../types/problem.js';
import type { SimulationResult } from '../types/result.js';
import type { SolverKind } from '../types/solver.js';
import { getModel, registerModel } from '../models/base.js';
import { MODELS } from '../models/index.js';
import { assertSolverSelectable, getSolverRoute } from './capabilities.js';
import { integrateModelTrajectory, isGenericSolverKind } from './ode-models.js';

// 注册全部模型 — 单一注册源位于 src/models/index.ts，此处仅遍历实例化注册。
for (const model of MODELS) {
    registerModel(model);
}

/** `solveProblem` 的可选项（WP07 增量 1；不传即与迁移前逐位一致） */
export interface SolveOptions {
    /**
     * 显式指定求解算法。
     *
     * 省略时走该模型的原生路径（能力表 `native[0]`），与迁移前行为逐位一致。
     * 显式指定时必须是能力表 `available` 里的算法，否则抛出 `SolverUnavailableError`。
     *
     * 当前只有 `projectile` / `uniform-linear` / `spring-oscillator` 三个模型
     * 开放了 `euler` / `rk4` 切换（其余模型只允许原生算法）。
     */
    readonly solver?: SolverKind;
    /**
     * 通用积分器的内部子步数（仅在 `solver` 为 `euler` / `rk4` 时生效，默认 1）。
     * 提高它可在同一输出节拍下观察误差收敛。
     */
    readonly substeps?: number;
}

/** 显式路由决策（供审计与测试断言"到底走了哪条路"） */
export interface SolveRoute {
    readonly model: string;
    /** 默认路径算法（能力表 native[0]） */
    readonly route: SolverKind;
    /** 本次实际执行的算法 */
    readonly effective: SolverKind;
    /** 是否由通用积分器接管轨迹 */
    readonly generic: boolean;
}

/**
 * 求解入口（保持既有签名与行为）。
 *
 * 与迁移前的唯一差别是**多了一次显式路由查表**：`getSolverRoute(model)` 从能力表
 * 取出该模型的原生算法并校验其已登记，随后仍调用模型自身的 `solveWithMeta`。
 * 因此默认路径的返回值（含 `meta.solver`、轨迹、图表、读数、告警）逐位不变。
 */
export function solveProblem(problem: PhysicsProblem, options?: SolveOptions): SimulationResult {
    const model = getModel(problem.model);
    const requested = options?.solver;

    // 默认路径：显式路由 → 模型原生求解（与迁移前逐位一致）
    if (requested === undefined) {
        // 显式路由查表：能力表未登记该模型时立刻抛错，而不是静默落到模型自身实现
        getSolverRoute(problem.model);
        return model.solveWithMeta(problem);
    }

    // 显式切换：必须有能力表授权（不满足会抛 SolverUnavailableError 并带禁用理由）
    assertSolverSelectable(problem.model, requested);

    const native = getSolverRoute(problem.model);
    if (requested === native) return model.solveWithMeta(problem);

    if (!isGenericSolverKind(requested)) {
        // 非通用积分器算法（boris / symplectic / discrete-event …）由模型自身实现，
        // 走到这里说明能力表把"模型自决"的算法误标成可切换 —— 直接抛错暴露问题。
        throw new Error(`模型 ${problem.model} 的 ${requested} 需要模型内部实现，不能由路由层接管`);
    }

    // 通用积分器路径：先跑一次原生解（校验/告警/图表/关键帧全部继承既有语义），
    // 再用积分器结果替换 trajectories —— 本增量只切换轨迹真源，不重算图表。
    const reference = model.solveWithMeta(problem);
    const trajectories = [integrateModelTrajectory(problem, requested, options?.substeps ?? 1)];
    return {
        ...reference,
        meta: { ...reference.meta, solver: 'numerical' },
        trajectories,
        warnings: [
            ...reference.warnings,
            `轨迹由通用 ${requested.toUpperCase()} 积分器生成（substeps=${options?.substeps ?? 1}）；` +
                `关键帧/图表/诊断仍取自原生解析参考解（WP07 增量 1 只切换轨迹真源）`
        ]
    };
}

/** 返回本次求解会走的路由（不执行求解），供审计脚本与测试使用 */
export function resolveSolveRoute(problem: PhysicsProblem, options?: SolveOptions): SolveRoute {
    const route = getSolverRoute(problem.model);
    const effective = options?.solver ?? route;
    if (effective !== route) assertSolverSelectable(problem.model, effective);
    return {
        model: problem.model,
        route,
        effective,
        generic: effective !== route && isGenericSolverKind(effective)
    };
}
