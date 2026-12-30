import type { ValidationResult, Vector2D } from '../../types/common.js';
import type { ConfigCodec, ConfigReadOptions, UnknownFieldPolicy } from '../types.js';
import { ExperimentConfigError } from '../../errors/index.js';
import type { ConfigIssue } from '../../errors/index.js';
import { PHYSICS_CONSTANTS } from '../../units/constants.js';

/**
 * WP07 增量 2 — 自由实验台配置层（`ExperimentDefinition.config` 的具体实现）
 *
 * 目标：一份**纯 JSON** 就能完整描述"自由实验台"的器材布置，可保存、可分享、
 * 可复现。所有字段都是原始类型（number / boolean / string / 数组），没有函数、
 * 没有 Map、没有 Date —— 因此 `JSON.stringify` 与 `serialize()` 的差别只在于键序。
 *
 * 复现性口径（测试逐条锁定）：
 *   1. `serialize` 使用**稳定键序**（对象键字典序），同一配置永远得到同一文本；
 *   2. 数值用 `String(n)`（ECMAScript 最短往返表示），不用 `toFixed`/`toPrecision`
 *      —— 后者在 V8 跨版本上末位可能不同（见 `docs/wp07/GOLDEN-DETERMINISM.md`）；
 *   3. `hash` = 稳定文本上的 FNV-1a 双通道（纯 32 位整数运算，跨引擎一致）；
 *   4. `normalize` 幂等：`normalize(normalize(x)) === normalize(x)`，
 *      因此 `deserialize(serialize(c))` 与 `c` 规范化后深相等。
 */

/** 配置结构版本 —— 语义破坏性调整时递增，并在 `deserialize` 里保留旧版本迁移分支 */
export const FREE_LAB_SCHEMA_VERSION = 1;

/** 二维向量（配置层，纯 JSON） */
export interface FreeLabVector {
    readonly x: number;
    readonly y: number;
}

/** 物体（质点 + 半径，用于碰撞与触地判定） */
export interface FreeLabBodyConfig {
    readonly id: string;
    readonly label: string;
    /** 质量 (kg)，必须 > 0 */
    readonly mass: number;
    /** 半径 (m)，≥ 0；0 表示纯质点（不参与"先接触"的几何判定） */
    readonly radius: number;
    /** 初始位置 (m)，y 轴向上为正 */
    readonly position: FreeLabVector;
    /** 初速度 (m/s) */
    readonly velocity: FreeLabVector;
    /** 渲染颜色（`#rrggbb`），只影响画面 */
    readonly color: string;
}

/** 弹簧（连物体与固定锚点） */
export interface FreeLabSpringConfig {
    readonly id: string;
    readonly label: string;
    /** 挂在哪个物体上（`FreeLabBodyConfig.id`） */
    readonly body: string;
    /** 固定锚点 (m) */
    readonly anchor: FreeLabVector;
    /** 劲度系数 k (N/m)，≥ 0 */
    readonly stiffness: number;
    /** 原长 L₀ (m)，≥ 0 */
    readonly naturalLength: number;
    /** 轴向阻尼 b (N·s/m)，≥ 0；0 表示理想弹簧 */
    readonly damping: number;
}

/** 约束：固定（pin）或水平导轨（horizontal-guide） */
export interface FreeLabConstraintConfig {
    readonly id: string;
    readonly label: string;
    readonly body: string;
    /**
     * - `pin`：物体被钉死，位置与速度恒为初值（当作固定支座）；
     * - `horizontal-guide`：物体只能沿水平方向动，y 恒为初值（光滑导轨，不提供摩擦，
     *   摩擦只由 `environment.ground` 提供，避免两处摩擦系数打架）。
     */
    readonly kind: 'pin' | 'horizontal-guide';
}

export interface FreeLabGravityConfig {
    readonly enabled: boolean;
    /** g (m/s²)，竖直向下 */
    readonly value: number;
}

/** 全局线性阻尼（空气阻力近似 F = −c·v） */
export interface FreeLabDampingConfig {
    readonly enabled: boolean;
    /** 阻尼系数 c (kg/s)，≥ 0 */
    readonly coefficient: number;
}

/** 地面：提供法向支撑 + 摩擦 + 恢复系数 */
export interface FreeLabGroundConfig {
    readonly enabled: boolean;
    /** 地面高度 y (m) */
    readonly y: number;
    /** 动摩擦因数 μ，≥ 0 */
    readonly friction: number;
    /** 恢复系数 e ∈ [0, 1] */
    readonly restitution: number;
}

/** 物体间碰撞 */
export interface FreeLabCollisionConfig {
    readonly enabled: boolean;
    /** 恢复系数 e ∈ [0, 1]：1 = 弹性，0 = 完全非弹性 */
    readonly restitution: number;
}

/** 时间与采样 */
export interface FreeLabTimeConfig {
    /** 仿真时长 (s)，> 0 */
    readonly duration: number;
    /** 输出采样间隔数；实际点数 = sampleCount + 1（与引擎既有口径一致） */
    readonly sampleCount: number;
}

/** 自由实验台配置（完整 JSON 描述） */
export interface FreeLabConfig {
    readonly schemaVersion: number;
    readonly title: string;
    readonly bodies: readonly FreeLabBodyConfig[];
    readonly springs: readonly FreeLabSpringConfig[];
    readonly constraints: readonly FreeLabConstraintConfig[];
    readonly environment: {
        readonly gravity: FreeLabGravityConfig;
        readonly damping: FreeLabDampingConfig;
        readonly ground: FreeLabGroundConfig;
    };
    readonly collisions: FreeLabCollisionConfig;
    readonly time: FreeLabTimeConfig;
}

const G_DEFAULT = PHYSICS_CONSTANTS.g.value;

/** 默认配置：一个 1 kg 的小球静止在地面上方 1 m 处，重力开、其余关（"空白实验台"） */
export function defaultFreeLabConfig(): FreeLabConfig {
    return {
        schemaVersion: FREE_LAB_SCHEMA_VERSION,
        title: '自由实验台',
        bodies: [
            {
                id: 'b1',
                label: '物体 1',
                mass: 1,
                radius: 0.1,
                position: { x: 0, y: 1 },
                velocity: { x: 0, y: 0 },
                color: '#2563eb'
            }
        ],
        springs: [],
        constraints: [],
        environment: {
            gravity: { enabled: true, value: G_DEFAULT },
            damping: { enabled: false, coefficient: 0 },
            ground: { enabled: true, y: 0, friction: 0, restitution: 0 }
        },
        collisions: { enabled: true, restitution: 0.6 },
        time: { duration: 2, sampleCount: 200 }
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 校验
// ─────────────────────────────────────────────────────────────────────────────

type Reader = {
    readonly issues: ConfigIssue[];
    readonly field: (path: string) => void;
};

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function readNumber(
    ctx: Reader,
    value: unknown,
    path: string,
    opts: {
        min?: number;
        max?: number;
        exclusiveMin?: boolean;
        integer?: boolean;
        /** 缺省时使用的默认值；`undefined` 表示该字段必填 */
        fallback?: number;
    }
): number {
    if (value === undefined && opts.fallback !== undefined) return opts.fallback;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        ctx.issues.push({
            field: path,
            reason: opts.fallback === undefined ? '必须给出有限数值（无默认值）' : '必须是有限数值'
        });
        return Number.NaN;
    }
    if (opts.integer && !Number.isInteger(value)) {
        ctx.issues.push({ field: path, reason: '必须是整数' });
    }
    if (opts.min !== undefined) {
        const bad = opts.exclusiveMin ? !(value > opts.min) : !(value >= opts.min);
        if (bad) {
            ctx.issues.push({
                field: path,
                reason: opts.exclusiveMin ? `必须大于 ${opts.min}` : `不能小于 ${opts.min}`
            });
        }
    }
    if (opts.max !== undefined && value > opts.max) {
        ctx.issues.push({ field: path, reason: `不能大于 ${opts.max}` });
    }
    return value;
}

function readBoolean(ctx: Reader, value: unknown, path: string, fallback: boolean): boolean {
    if (value === undefined) return fallback;
    if (typeof value !== 'boolean') {
        ctx.issues.push({ field: path, reason: '必须是布尔值' });
        return fallback;
    }
    return value;
}

function readString(ctx: Reader, value: unknown, path: string, fallback: string): string {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || value.length === 0) {
        ctx.issues.push({ field: path, reason: '必须是非空字符串' });
        return fallback;
    }
    return value;
}

function readVector(ctx: Reader, value: unknown, path: string, fallback: FreeLabVector | undefined): FreeLabVector {
    if (value === undefined) {
        if (fallback === undefined) {
            ctx.issues.push({ field: path, reason: '必须给出 {x, y} 坐标（无默认值）' });
            return { x: Number.NaN, y: Number.NaN };
        }
        return fallback;
    }
    if (!isRecord(value)) {
        ctx.issues.push({ field: path, reason: '必须是 {x, y} 对象' });
        return fallback ?? { x: Number.NaN, y: Number.NaN };
    }
    return {
        x: readNumber(ctx, value.x, `${path}.x`, {}),
        y: readNumber(ctx, value.y, `${path}.y`, {})
    };
}

function readArray(ctx: Reader, value: unknown, path: string, fallback: unknown[]): unknown[] {
    if (value === undefined) return fallback;
    if (!Array.isArray(value)) {
        ctx.issues.push({ field: path, reason: '必须是数组' });
        return fallback;
    }
    return value;
}

// ─────────────────────────────────────────────────────────────────────────────
// 未知字段策略（严格拒绝 / 显式忽略并告警）
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 已建模字段白名单 —— 与 `FreeLabConfig` 接口逐字段对应。
 *
 * 为什么用白名单而不是"漫反射式地看有没有默认值"：白名单是**可枚举**的，新增字段
 * 时必须同时改这里，否则新字段会被当成未知字段拒掉 —— 这个"忘了登记"的错误在开发期
 * 就会由 `unknownFreeLabFields(defaultFreeLabConfig()) === []` 这条测试暴露，
 * 比"线上悄悄丢字段"要好。
 */
const CONFIG_FIELDS = {
    root: ['schemaVersion', 'title', 'bodies', 'springs', 'constraints', 'environment', 'collisions', 'time'],
    body: ['id', 'label', 'mass', 'radius', 'position', 'velocity', 'color'],
    spring: ['id', 'label', 'body', 'anchor', 'stiffness', 'naturalLength', 'damping'],
    constraint: ['id', 'label', 'body', 'kind'],
    environment: ['gravity', 'damping', 'ground'],
    gravity: ['enabled', 'value'],
    damping: ['enabled', 'coefficient'],
    ground: ['enabled', 'y', 'friction', 'restitution'],
    collisions: ['enabled', 'restitution'],
    time: ['duration', 'sampleCount'],
    vector: ['x', 'y']
} as const satisfies Record<string, readonly string[]>;

/** 未知字段策略的默认值：严格拒绝 */
export const DEFAULT_UNKNOWN_FIELD_POLICY: UnknownFieldPolicy = 'reject';

/** 收集未知字段路径（含嵌套与数组下标），顺序为对象键的插入顺序 */
function collectUnknownFields(input: unknown): string[] {
    const unknown: string[] = [];
    const scan = (value: unknown, allowed: readonly string[], path: string): void => {
        if (!isRecord(value)) return;
        for (const key of Object.keys(value)) {
            if (!allowed.includes(key)) unknown.push(path === '$' ? key : `${path}.${key}`);
        }
    };
    const scanVector = (value: unknown, path: string): void => scan(value, CONFIG_FIELDS.vector, path);

    if (!isRecord(input)) return unknown;
    scan(input, CONFIG_FIELDS.root, '$');

    if (Array.isArray(input.bodies)) {
        input.bodies.forEach((raw, i) => {
            const path = `bodies[${i}]`;
            scan(raw, CONFIG_FIELDS.body, path);
            if (isRecord(raw)) {
                scanVector(raw.position, `${path}.position`);
                scanVector(raw.velocity, `${path}.velocity`);
            }
        });
    }
    if (Array.isArray(input.springs)) {
        input.springs.forEach((raw, i) => {
            const path = `springs[${i}]`;
            scan(raw, CONFIG_FIELDS.spring, path);
            if (isRecord(raw)) scanVector(raw.anchor, `${path}.anchor`);
        });
    }
    if (Array.isArray(input.constraints)) {
        input.constraints.forEach((raw, i) => scan(raw, CONFIG_FIELDS.constraint, `constraints[${i}]`));
    }
    if (isRecord(input.environment)) {
        const env = input.environment;
        scan(env, CONFIG_FIELDS.environment, 'environment');
        if (isRecord(env.gravity)) scan(env.gravity, CONFIG_FIELDS.gravity, 'environment.gravity');
        if (isRecord(env.damping)) scan(env.damping, CONFIG_FIELDS.damping, 'environment.damping');
        if (isRecord(env.ground)) scan(env.ground, CONFIG_FIELDS.ground, 'environment.ground');
    }
    if (isRecord(input.collisions)) scan(input.collisions, CONFIG_FIELDS.collisions, 'collisions');
    if (isRecord(input.time)) scan(input.time, CONFIG_FIELDS.time, 'time');
    return unknown;
}

/** 列出配置里"未建模"的字段路径（只读检查，不抛错；供 UI 预检与测试使用） */
export function unknownFreeLabFields(input: unknown): readonly string[] {
    return collectUnknownFields(input);
}

/** 把被忽略的字段路径转成一句可读告警（`ignore` 模式专用）；无忽略项返回 `undefined` */
export function describeIgnoredFreeLabFields(paths: readonly string[]): string | undefined {
    if (paths.length === 0) return undefined;
    return `已忽略 ${paths.length} 个未建模字段：${paths.join('、')}（不参与计算，也不进入配置指纹）`;
}

/**
 * 规范化 + 校验（唯一入口）。
 *
 * 设计取舍：**不做"多缺字段就多猜"式宽松解析**，只对"有安全默认值"的字段补默认
 * （重力 g、地面高度、恢复系数等）。质量/刚度/位置这类没有安全默认值的字段必须显式给出
 * —— 猜错会让实验"看起来能跑但物理错了"，比直接报错更糟。
 *
 * 未知字段按 `options.unknownFields` 处理：默认严格拒绝（一次列出全部路径），
 * 显式 `'ignore'` 时忽略但可通过 {@link unknownFreeLabFields} 取回路径用于告警。
 */
export function normalizeFreeLabConfig(input: unknown, options: ConfigReadOptions = {}): FreeLabConfig {
    const unknownFields = collectUnknownFields(input);
    const policy = options.unknownFields ?? DEFAULT_UNKNOWN_FIELD_POLICY;
    if (policy === 'reject' && unknownFields.length > 0) {
        throw new ExperimentConfigError(
            unknownFields.map(field => ({
                field,
                reason: '未建模字段（默认严格模式拒绝；确需携带请显式传 { unknownFields: "ignore" }）'
            }))
        );
    }

    const ctx: Reader = { issues: [], field: () => undefined };
    if (!isRecord(input)) {
        throw new ExperimentConfigError([{ field: '$', reason: '配置必须是 JSON 对象' }]);
    }

    if (input.schemaVersion !== undefined && input.schemaVersion !== FREE_LAB_SCHEMA_VERSION) {
        throw new ExperimentConfigError([
            {
                field: 'schemaVersion',
                reason: `不支持的结构版本 ${String(input.schemaVersion)}（当前 ${FREE_LAB_SCHEMA_VERSION}）`
            }
        ]);
    }

    const base = defaultFreeLabConfig();
    const title = readString(ctx, input.title, 'title', base.title);

    const bodiesRaw = readArray(ctx, input.bodies, 'bodies', []);
    if (bodiesRaw.length === 0) {
        ctx.issues.push({ field: 'bodies', reason: '至少需要一个物体' });
    }
    const seenIds = new Set<string>();
    const bodies = bodiesRaw.map((raw, i) => {
        const path = `bodies[${i}]`;
        if (!isRecord(raw)) {
            ctx.issues.push({ field: path, reason: '物体必须是对象' });
            return null;
        }
        const id = readString(ctx, raw.id, `${path}.id`, `b${i + 1}`);
        if (seenIds.has(id)) ctx.issues.push({ field: `${path}.id`, reason: `物体 id 重复：${id}` });
        seenIds.add(id);
        const b: FreeLabBodyConfig = {
            id,
            label: readString(ctx, raw.label, `${path}.label`, id),
            mass: readNumber(ctx, raw.mass, `${path}.mass`, { min: 0, exclusiveMin: true }),
            radius: readNumber(ctx, raw.radius, `${path}.radius`, { min: 0, fallback: 0 }),
            position: readVector(ctx, raw.position, `${path}.position`, undefined),
            velocity: readVector(ctx, raw.velocity, `${path}.velocity`, { x: 0, y: 0 }),
            color: readString(ctx, raw.color, `${path}.color`, '#2563eb')
        };
        return b;
    });

    const springsRaw = readArray(ctx, input.springs, 'springs', []);
    const springs = springsRaw.map((raw, i) => {
        const path = `springs[${i}]`;
        if (!isRecord(raw)) {
            ctx.issues.push({ field: path, reason: '弹簧必须是对象' });
            return null;
        }
        const body = readString(ctx, raw.body, `${path}.body`, '');
        if (!seenIds.has(body)) ctx.issues.push({ field: `${path}.body`, reason: `物体不存在：${body}` });
        const s: FreeLabSpringConfig = {
            id: readString(ctx, raw.id, `${path}.id`, `s${i + 1}`),
            label: readString(ctx, raw.label, `${path}.label`, `弹簧 ${i + 1}`),
            body,
            anchor: readVector(ctx, raw.anchor, `${path}.anchor`, undefined),
            stiffness: readNumber(ctx, raw.stiffness, `${path}.stiffness`, { min: 0 }),
            naturalLength: readNumber(ctx, raw.naturalLength, `${path}.naturalLength`, { min: 0 }),
            damping: readNumber(ctx, raw.damping, `${path}.damping`, { min: 0, fallback: 0 })
        };
        return s;
    });

    const constraintsRaw = readArray(ctx, input.constraints, 'constraints', []);
    const constraintBodyIds = new Set<string>();
    const constraints = constraintsRaw.map((raw, i) => {
        const path = `constraints[${i}]`;
        if (!isRecord(raw)) {
            ctx.issues.push({ field: path, reason: '约束必须是对象' });
            return null;
        }
        const body = readString(ctx, raw.body, `${path}.body`, '');
        if (!seenIds.has(body)) ctx.issues.push({ field: `${path}.body`, reason: `物体不存在：${body}` });
        if (constraintBodyIds.has(body)) {
            ctx.issues.push({ field: `${path}.body`, reason: `同一物体只能有一个约束：${body}` });
        }
        constraintBodyIds.add(body);
        const kind = raw.kind;
        if (kind !== 'pin' && kind !== 'horizontal-guide') {
            ctx.issues.push({ field: `${path}.kind`, reason: '约束类型只能是 pin 或 horizontal-guide' });
        }
        const c: FreeLabConstraintConfig = {
            id: readString(ctx, raw.id, `${path}.id`, `c${i + 1}`),
            label: readString(ctx, raw.label, `${path}.label`, kind === 'pin' ? '固定支座' : '水平导轨'),
            body,
            kind: kind === 'pin' ? 'pin' : 'horizontal-guide'
        };
        return c;
    });

    const envRaw = isRecord(input.environment) ? input.environment : {};
    if (input.environment !== undefined && !isRecord(input.environment)) {
        ctx.issues.push({ field: 'environment', reason: '环境必须是对象' });
    }
    const gravityRaw = isRecord(envRaw.gravity) ? envRaw.gravity : {};
    const dampingRaw = isRecord(envRaw.damping) ? envRaw.damping : {};
    const groundRaw = isRecord(envRaw.ground) ? envRaw.ground : {};

    const environment = {
        gravity: {
            enabled: readBoolean(ctx, gravityRaw.enabled, 'environment.gravity.enabled', true),
            value: readNumber(ctx, gravityRaw.value, 'environment.gravity.value', {
                min: 0,
                fallback: base.environment.gravity.value
            })
        },
        damping: {
            enabled: readBoolean(ctx, dampingRaw.enabled, 'environment.damping.enabled', false),
            coefficient: readNumber(ctx, dampingRaw.coefficient, 'environment.damping.coefficient', {
                min: 0,
                fallback: 0
            })
        },
        ground: {
            enabled: readBoolean(ctx, groundRaw.enabled, 'environment.ground.enabled', true),
            y: readNumber(ctx, groundRaw.y, 'environment.ground.y', { fallback: 0 }),
            friction: readNumber(ctx, groundRaw.friction, 'environment.ground.friction', { min: 0, fallback: 0 }),
            restitution: readNumber(ctx, groundRaw.restitution, 'environment.ground.restitution', {
                min: 0,
                max: 1,
                fallback: 0
            })
        }
    };

    const collisionRaw = isRecord(input.collisions) ? input.collisions : {};
    const collisions = {
        enabled: readBoolean(ctx, collisionRaw.enabled, 'collisions.enabled', true),
        restitution: readNumber(ctx, collisionRaw.restitution, 'collisions.restitution', {
            min: 0,
            max: 1,
            fallback: base.collisions.restitution
        })
    };

    const timeRaw = isRecord(input.time) ? input.time : {};
    if (input.time !== undefined && !isRecord(input.time)) {
        ctx.issues.push({ field: 'time', reason: '时间配置必须是对象' });
    }
    const time = {
        duration: readNumber(ctx, timeRaw.duration, 'time.duration', { min: 0, exclusiveMin: true }),
        sampleCount: readNumber(ctx, timeRaw.sampleCount, 'time.sampleCount', { min: 2, integer: true })
    };

    if (ctx.issues.length > 0) throw new ExperimentConfigError(ctx.issues);

    const config: FreeLabConfig = {
        schemaVersion: FREE_LAB_SCHEMA_VERSION,
        title,
        bodies: bodies as FreeLabBodyConfig[],
        springs: springs as FreeLabSpringConfig[],
        constraints: constraints as FreeLabConstraintConfig[],
        environment,
        collisions,
        time
    };

    // 跨字段物理合理性检查（结构合法但物理无意义 → 也要拦）
    const crossIssues: ConfigIssue[] = [];
    if (config.environment.gravity.enabled && !(config.environment.gravity.value > 0)) {
        // 允许 g = 0（"失重"是合法教学配置），但开启重力却给 0 说明参数面板没同步
        crossIssues.push({
            field: 'environment.gravity.value',
            reason: '重力已开启但 g 为 0；如要失重请关闭 gravity.enabled'
        });
    }
    if (config.environment.damping.enabled && !(config.environment.damping.coefficient > 0)) {
        crossIssues.push({
            field: 'environment.damping.coefficient',
            reason: '阻尼已开启但系数为 0；如不要阻尼请关闭 damping.enabled'
        });
    }
    if (config.environment.ground.enabled && config.environment.ground.y >= Number.MAX_SAFE_INTEGER) {
        crossIssues.push({ field: 'environment.ground.y', reason: '地面高度超出可用范围' });
    }
    if (crossIssues.length > 0) throw new ExperimentConfigError(crossIssues);

    return config;
}

/** 结构/范围校验（不抛错），供参数面板实时反馈 */
export function validateFreeLabConfig(input: unknown): ValidationResult {
    try {
        normalizeFreeLabConfig(input);
        return { valid: true, errors: [], warnings: [] };
    } catch (error) {
        if (error instanceof ExperimentConfigError) {
            return {
                valid: false,
                errors: error.issues.map(i => ({
                    code: 'EXPERIMENT_CONFIG_INVALID',
                    message: i.reason,
                    param: i.field
                })),
                warnings: []
            };
        }
        throw error;
    }
}

// ─────────────────────────────────────────────────────────────────────────────
// 稳定序列化 + 指纹
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 稳定键序 JSON：对象键按字典序输出，数组保持顺序。
 *
 * 不用 `JSON.stringify(obj, keys)` —— 它只对顶层/同构对象排序键，嵌套与数组元素
 * 都会漏。递归实现保证任意深度的键序都由内容决定。
 */
export function stableStringify(value: unknown): string {
    if (value === null) return 'null';
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new RangeError(`不可序列化的数值：${String(value)}`);
        return String(value);
    }
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'string') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    if (typeof value === 'object') {
        const record = value as Record<string, unknown>;
        const keys = Object.keys(record)
            .filter(k => record[k] !== undefined)
            .sort();
        return `{${keys.map(k => `${JSON.stringify(k)}:${stableStringify(record[k])}`).join(',')}}`;
    }
    throw new TypeError(`不可序列化的类型：${typeof value}`);
}

/** FNV-1a 32 位（两次不同偏移/素数 → 64 位量级的文本指纹，纯整数运算跨引擎一致） */
function fnv1a(text: string, seed: number, prime: number): number {
    let hash = seed;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, prime) >>> 0;
    }
    return hash >>> 0;
}

/**
 * 配置指纹：`<16 位十六进制>`，同一配置（含键序不同）恒等。
 *
 * **作用边界**：只覆盖**已建模字段**，用途是"变更检测 / 存档去重"。它不是签名：
 * 无密钥、可任意构造碰撞，**不能**用于鉴权、防篡改或校验来源（见契约文档 §2.5）。
 */
export function freeLabConfigHash(config: FreeLabConfig): string {
    const text = stableStringify(normalizeFreeLabConfig(config));
    const a = fnv1a(text, 0x811c9dc5, 0x01000193).toString(16).padStart(8, '0');
    const b = fnv1a(text, 0x9e3779b9, 0x85ebca6b).toString(16).padStart(8, '0');
    return `${a}${b}`;
}

/** 从 JSON 文本读入的完整结果（含"被忽略了什么"的通道） */
export interface FreeLabConfigReadResult {
    readonly config: FreeLabConfig;
    /** 未建模、已按 `ignore` 策略丢弃的字段路径（`reject` 模式下必然为空——有就直接抛错） */
    readonly ignoredPaths: readonly string[];
    /** 可直接并入 `ExperimentSimulation.warnings` 的可读告警 */
    readonly warnings: readonly string[];
}

/**
 * 从 JSON 文本读配置（`ignore` 模式的告警通道）。
 *
 * `deserialize` 只返回配置本身，无法把"我丢了哪些字段"传出来；需要告警时用本函数。
 * 默认策略与 `deserialize` 一致（严格拒绝），此时 `ignoredPaths` 恒为空。
 */
export function readFreeLabConfigText(text: string, options: ConfigReadOptions = {}): FreeLabConfigReadResult {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new ExperimentConfigError([{ field: '$', reason: '不是合法 JSON 文本' }]);
    }
    const ignoredPaths = collectUnknownFields(parsed);
    const config = normalizeFreeLabConfig(parsed, options);
    const warning = describeIgnoredFreeLabFields(ignoredPaths);
    return { config, ignoredPaths, warnings: warning ? [warning] : [] };
}

/** 配置层实现（`ExperimentDefinition.config`） */
export const FREE_LAB_CONFIG_CODEC: ConfigCodec<FreeLabConfig> = {
    schemaVersion: FREE_LAB_SCHEMA_VERSION,
    jsonSchema: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://physvis.dev/schema/free-lab-config.v1.json',
        title: '自由实验台配置',
        type: 'object',
        additionalProperties: false,
        required: ['bodies', 'time'],
        properties: {
            schemaVersion: { const: FREE_LAB_SCHEMA_VERSION },
            title: { type: 'string' },
            bodies: {
                type: 'array',
                minItems: 1,
                items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['id', 'mass', 'position'],
                    properties: {
                        id: { type: 'string', minLength: 1 },
                        label: { type: 'string' },
                        mass: { type: 'number', exclusiveMinimum: 0 },
                        radius: { type: 'number', minimum: 0 },
                        position: { $ref: '#/$defs/vector' },
                        velocity: { $ref: '#/$defs/vector' },
                        color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }
                    }
                }
            },
            springs: {
                type: 'array',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['body', 'anchor', 'stiffness', 'naturalLength'],
                    properties: {
                        id: { type: 'string' },
                        body: { type: 'string' },
                        anchor: { $ref: '#/$defs/vector' },
                        stiffness: { type: 'number', minimum: 0 },
                        naturalLength: { type: 'number', minimum: 0 },
                        damping: { type: 'number', minimum: 0 }
                    }
                }
            },
            constraints: {
                type: 'array',
                items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['body', 'kind'],
                    properties: {
                        id: { type: 'string' },
                        body: { type: 'string' },
                        kind: { enum: ['pin', 'horizontal-guide'] }
                    }
                }
            },
            environment: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    gravity: {
                        type: 'object',
                        additionalProperties: false,
                        properties: { enabled: { type: 'boolean' }, value: { type: 'number', minimum: 0 } }
                    },
                    damping: {
                        type: 'object',
                        additionalProperties: false,
                        properties: { enabled: { type: 'boolean' }, coefficient: { type: 'number', minimum: 0 } }
                    },
                    ground: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                            enabled: { type: 'boolean' },
                            y: { type: 'number' },
                            friction: { type: 'number', minimum: 0 },
                            restitution: { type: 'number', minimum: 0, maximum: 1 }
                        }
                    }
                }
            },
            collisions: {
                type: 'object',
                additionalProperties: false,
                properties: { enabled: { type: 'boolean' }, restitution: { type: 'number', minimum: 0, maximum: 1 } }
            },
            time: {
                type: 'object',
                additionalProperties: false,
                required: ['duration', 'sampleCount'],
                properties: {
                    duration: { type: 'number', exclusiveMinimum: 0 },
                    sampleCount: { type: 'integer', minimum: 2 }
                }
            }
        },
        $defs: {
            vector: {
                type: 'object',
                additionalProperties: false,
                required: ['x', 'y'],
                properties: { x: { type: 'number' }, y: { type: 'number' } }
            }
        }
    },
    defaults: defaultFreeLabConfig,
    validate: validateFreeLabConfig,
    normalize: normalizeFreeLabConfig,
    serialize: config => stableStringify(normalizeFreeLabConfig(config)),
    deserialize: (json, options) => readFreeLabConfigText(json, options).config,
    hash: freeLabConfigHash
};

// ─────────────────────────────────────────────────────────────────────────────
// 小工具
// ─────────────────────────────────────────────────────────────────────────────

/** 取某个物体的约束（无则 undefined） */
export function constraintOf(config: FreeLabConfig, bodyId: string): FreeLabConstraintConfig | undefined {
    return config.constraints.find(c => c.body === bodyId);
}

/** 挂在某物体上的弹簧 */
export function springsOf(config: FreeLabConfig, bodyId: string): readonly FreeLabSpringConfig[] {
    return config.springs.filter(s => s.body === bodyId);
}

/** 配置是否含耗散机制（阻尼 / 干摩擦 / 非弹性碰撞 / 非弹性触地） */
export function isDissipative(config: FreeLabConfig): boolean {
    if (config.environment.damping.enabled && config.environment.damping.coefficient > 0) return true;
    if (config.environment.ground.enabled) {
        if (config.environment.ground.friction > 0) return true;
        if (config.environment.ground.restitution < 1) return true;
    }
    // 碰撞只在两体及以上才可能发生：单物体配置里 restitution<1 不会耗散能量
    if (config.collisions.enabled && config.collisions.restitution < 1 && config.bodies.length >= 2) return true;
    return config.springs.some(s => s.damping > 0);
}

/** 输出时间栅格（含 t=0，共 sampleCount+1 点，与引擎既有采样口径一致） */
export function timeGrid(config: FreeLabConfig): { readonly dt: number; readonly times: readonly number[] } {
    const dt = config.time.duration / config.time.sampleCount;
    const times: number[] = [];
    for (let i = 0; i <= config.time.sampleCount; i++) times.push(i * dt);
    return { dt, times };
}

/** 向量工具（配置层局部，避免把 `Vec2` 的抛错语义带进纯数据计算） */
export const freeLabVec = {
    add: (a: Vector2D, b: Vector2D): Vector2D => ({ x: a.x + b.x, y: a.y + b.y }),
    sub: (a: Vector2D, b: Vector2D): Vector2D => ({ x: a.x - b.x, y: a.y - b.y }),
    scale: (a: Vector2D, s: number): Vector2D => ({ x: a.x * s, y: a.y * s }),
    dot: (a: Vector2D, b: Vector2D): number => a.x * b.x + a.y * b.y,
    norm: (a: Vector2D): number => Math.hypot(a.x, a.y)
};
