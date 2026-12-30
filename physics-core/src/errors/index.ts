/** 物理引擎基础错误 */
export class PhysicsError extends Error {
    readonly code: string;
    readonly details: Record<string, unknown>;

    constructor(code: string, message: string, details: Record<string, unknown> = {}) {
        super(message);
        this.name = 'PhysicsError';
        this.code = code;
        this.details = details;
    }
}

/** 模型不支持 */
export class UnsupportedModelError extends PhysicsError {
    constructor(modelType: string, reason: string) {
        super('UNSUPPORTED_MODEL', `模型 "${modelType}" 不支持: ${reason}`, { modelType, reason });
        this.name = 'UnsupportedModelError';
    }
}

/** 参数超出范围 */
export class ParameterOutOfRangeError extends PhysicsError {
    constructor(param: string, value: number, range: [number, number]) {
        super('PARAMETER_OUT_OF_RANGE', `参数 "${param}" = ${value} 超出范围 [${range[0]}, ${range[1]}]`, {
            param,
            value,
            min: range[0],
            max: range[1]
        });
        this.name = 'ParameterOutOfRangeError';
    }
}

/**
 * 求解器不可用 —— WP07 显式路由：请求了模型能力表未开放（或被禁用）的算法。
 *
 * 与 `UnsupportedModelError` 区分：模型本身存在且可解，只是**不能用这个算法解**。
 * 消息里必须带上禁用理由，避免调用方只能看到"失败"却不知道原因。
 */
export class SolverUnavailableError extends PhysicsError {
    constructor(modelType: string, solver: string, reason: string) {
        super('SOLVER_UNAVAILABLE', `模型 "${modelType}" 不能用求解器 "${solver}" 求解: ${reason}`, {
            modelType,
            solver,
            reason
        });
        this.name = 'SolverUnavailableError';
    }
}

/** 实验配置（JSON）中的单条问题：字段路径 + 可读原因 */
export interface ConfigIssue {
    /** 字段路径，如 `bodies[0].mass` / `environment.ground.friction` */
    readonly field: string;
    /** 为什么非法（中文，可直接展示给学生/教师） */
    readonly reason: string;
}

/**
 * 实验配置非法 —— WP07 增量 2 的 `ExperimentDefinition` 配置层错误。
 *
 * 与 `ParameterOutOfRangeError` 的区别：后者面向**单个模型参数**（由模型自身校验），
 * 本错误面向**整份自由实验台 JSON 配置**（跨字段约束、结构缺字段、版本不匹配），
 * 因此一次性携带全部问题（`issues`），便于参数面板逐条高亮而不是"一次只报一个"。
 */
export class ExperimentConfigError extends PhysicsError {
    readonly issues: readonly ConfigIssue[];

    constructor(issues: readonly ConfigIssue[]) {
        const detail = issues.map(i => `${i.field}（${i.reason}）`).join('；');
        super('EXPERIMENT_CONFIG_INVALID', `实验配置有 ${issues.length} 处非法：${detail}`, { issues });
        this.name = 'ExperimentConfigError';
        this.issues = issues;
    }
}

/** 守恒律校验失败 */
export class ConsistencyViolationError extends PhysicsError {
    constructor(law: string, expected: number, actual: number, tolerance: number) {
        super(
            'CONSISTENCY_VIOLATION',
            `${law} 守恒校验失败: 期望=${expected}, 实际=${actual}, 误差=${Math.abs(actual - expected)} > 容差=${tolerance}`,
            { law, expected, actual, tolerance, deviation: Math.abs(actual - expected) }
        );
        this.name = 'ConsistencyViolationError';
    }
}
