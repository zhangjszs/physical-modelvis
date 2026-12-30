import type { PhysicsProblem, ModelType } from '../types/problem.js';
import type { TrajectoryPoint } from '../types/result.js';
import type { Vector2D } from '../types/common.js';
import { PHYSICS_CONSTANTS } from '../units/constants.js';
import { kineticEnergy } from '../physics/kinematics.js';
import { Vec2 } from '../math/vector2d.js';
import type { AccelerationFn, OdeState, StepperFn } from './integrators.js';
import { eulerStep, integrateOde, rk4Step } from './integrators.js';

/**
 * WP07 — 通用步进积分器的"右端函数"登记表。
 *
 * 只有在这里显式登记的模型，才允许通过
 * `solveProblem(problem, { solver: 'euler' | 'rk4' })` 走通用积分器。
 * 登记条件是**严格的**：模型的运动方程必须能脱离模型实现被完整、无歧义地
 * 写成 `x″ = a(t, x, v)`，且不依赖模型私有的参数提取逻辑。
 *
 * 未登记的模型在能力表里对这些 kind 给出禁用理由（例如 `uniform-accelerated`
 * 的加速度来自模型私有的 `extractAcceleration`（重力/斜面/摩擦三分支），
 * 在公开右端函数之前套通用积分器会导致"与模型自身公式不同源"的二义性）。
 *
 * 注意：本层**不改变**任何一个模型的默认求解路径，只在调用方显式切换算法时使用。
 */

/** 由 problem 派生的积分任务描述 */
export interface GenericOdeTask {
    readonly initial: OdeState;
    readonly acceleration: AccelerationFn;
    /** 输出样本数（含 t=0） */
    readonly samples: number;
    /** 相邻输出样本的物理时长（s） */
    readonly dt: number;
    /** 能量读数（可选） */
    readonly energy?: (state: OdeState) => { kineticEnergy?: number; potentialEnergy?: number };
    /** 事件终止（如落地） */
    readonly stop?: (state: OdeState) => boolean;
}

export interface GenericOdeEntry {
    readonly model: ModelType;
    /** 为什么该模型的运动方程可以脱离模型实现独立写出（迁移/评审依据） */
    readonly rationale: string;
    readonly build: (problem: PhysicsProblem) => GenericOdeTask;
}

const G = (problem: PhysicsProblem): number => problem.environment?.gravity?.value ?? PHYSICS_CONSTANTS.g.value;
const GROUND = (problem: PhysicsProblem): number => problem.environment?.ground?.y ?? 0;

/** 抛体：a = (0, −g)，落地即止（与 projectile 模型的"落地截断"语义一致）。 */
const projectileEntry: GenericOdeEntry = {
    model: 'projectile',
    rationale: '抛体在重力场中只有恒定加速度 a=(0,−g)，右端函数与位置/速度无关，可独立写出',
    build: problem => {
        const body = problem.bodies[0]!;
        const g = G(problem);
        const groundY = GROUND(problem);
        const m = body.mass.value;
        const duration = problem.timeConfig.duration;
        // 既有模型按 `for (i = 0; i <= sampleCount; i++)` 采样 → 点数为 sampleCount + 1
        const samples = (problem.timeConfig.sampleCount ?? 1000) + 1;
        return {
            initial: { t: 0, position: { ...body.position }, velocity: { ...body.velocity } },
            acceleration: () => ({ x: 0, y: -g }),
            energy: s => ({
                kineticEnergy: kineticEnergy(m, Vec2.magnitude(s.velocity)),
                potentialEnergy: m * g * Math.max(0, s.position.y - groundY)
            }),
            stop: s => s.t > 0 && s.position.y < groundY,
            samples,
            dt: duration / (samples - 1)
        };
    }
};

/** 匀速直线：a = 0。用于验证"无加速度时任何积分器都必须精确"。 */
const uniformLinearEntry: GenericOdeEntry = {
    model: 'uniform-linear',
    rationale: '匀速直线运动加速度恒为零，任何一阶以上积分器都应给出与解析解逐位一致的轨迹',
    build: problem => {
        const body = problem.bodies[0]!;
        const m = body.mass.value;
        const duration = problem.timeConfig.duration;
        const samples = (problem.timeConfig.sampleCount ?? 1000) + 1;
        return {
            initial: { t: 0, position: { ...body.position }, velocity: { ...body.velocity } },
            acceleration: () => ({ x: 0, y: 0 }),
            energy: s => ({
                kineticEnergy: kineticEnergy(m, Vec2.magnitude(s.velocity)),
                potentialEnergy: 0
            }),
            samples,
            dt: duration / (samples - 1)
        };
    }
};

/**
 * 弹簧振子：沿锚点—物体轴的一维阻尼振动。
 *
 * 运动方程（与 spring-oscillator 解析解同源）：
 *   x  = |r − anchor| − L₀（相对原长的伸长量）
 *   x_eq = m·g∥ / k（重力沿轴分量造成的平衡伸长）
 *   m·ẍ = −k·(x − x_eq) − c·ẋ
 * 其中 g∥ = −g·axisDir.y（y 轴向上为正），c 为空气阻力系数（未启用则 0）。
 */
const springOscillatorEntry: GenericOdeEntry = {
    model: 'spring-oscillator',
    rationale: '弹簧振子的运动方程 mẍ = −k(x−x_eq) − cẋ 沿锚点轴可独立写出（含重力沿轴分量与线性阻尼），与解析解同源',
    build: problem => {
        const body = problem.bodies[0]!;
        const spring = problem.constraints?.spring;
        if (!spring) throw new Error('弹簧振子模型需要 constraints.spring 配置');
        const m = body.mass.value;
        const k = spring.springConstant;
        const L0 = spring.naturalLength;
        const anchor = spring.anchorPoint;
        const damping = problem.environment?.airResistance?.enabled
            ? (problem.environment.airResistance.coefficient ?? 0)
            : 0;
        const gravityEnabled = problem.environment?.gravity?.enabled ?? false;
        const gravityValue = problem.environment?.gravity?.value ?? 0;

        const d = Vec2.sub(body.position, anchor);
        const len = Vec2.magnitude(d);
        const axis: Vector2D = len > 0 ? { x: d.x / len, y: d.y / len } : { x: 1, y: 0 };
        const gravityAlongAxis = gravityEnabled ? -gravityValue * axis.y : 0;
        const xEq = k > 0 ? (m * gravityAlongAxis) / k : 0;
        const duration = problem.timeConfig.duration;
        const samples = (problem.timeConfig.sampleCount ?? 1000) + 1;

        const along = (v: Vector2D): number => Vec2.dot(v, axis);

        return {
            initial: { t: 0, position: { ...body.position }, velocity: { ...body.velocity } },
            acceleration: s => {
                const x = along(Vec2.sub(s.position, anchor)) - L0;
                const v = along(s.velocity);
                const a = (-k * (x - xEq) - damping * v) / m;
                return { x: axis.x * a, y: axis.y * a };
            },
            energy: s => {
                const x = along(Vec2.sub(s.position, anchor)) - L0;
                return {
                    kineticEnergy: kineticEnergy(m, Vec2.magnitude(s.velocity)),
                    potentialEnergy: 0.5 * k * x * x - m * gravityAlongAxis * x
                };
            },
            samples,
            dt: duration / (samples - 1)
        };
    }
};

/** 已登记通用积分器的模型 → 任务构造器（能力表对 euler/rk4 的可用性以此为准） */
export const GENERIC_ODE_ENTRIES: readonly GenericOdeEntry[] = [
    projectileEntry,
    uniformLinearEntry,
    springOscillatorEntry
];

const BY_MODEL = new Map<ModelType, GenericOdeEntry>(GENERIC_ODE_ENTRIES.map(e => [e.model, e]));

/** 该模型是否提供通用 ODE 右端函数（可被 euler/rk4 积分器接管轨迹） */
export function hasGenericOde(model: ModelType): boolean {
    return BY_MODEL.has(model);
}

/** 取模型对应的通用 ODE 任务构造器（未登记返回 undefined） */
export function getGenericOde(model: ModelType): GenericOdeEntry | undefined {
    return BY_MODEL.get(model);
}

/** 通用积分器支持的算法种类 */
export type GenericSolverKind = 'euler' | 'rk4';

const STEPPERS: Record<GenericSolverKind, StepperFn> = { euler: eulerStep, rk4: rk4Step };

/** 该 kind 是否由通用积分器承接 */
export function isGenericSolverKind(kind: string): kind is GenericSolverKind {
    return kind === 'euler' || kind === 'rk4';
}

/**
 * 用通用积分器解出轨迹。
 *
 * @param substeps 每个输出间隔内的内部子步数（默认 1）。提高它可在同一输出
 *                 节拍下观察误差随步长缩小而下降（收敛阶验证）。
 */
export function integrateModelTrajectory(
    problem: PhysicsProblem,
    kind: GenericSolverKind,
    substeps = 1
): TrajectoryPoint[] {
    const entry = BY_MODEL.get(problem.model);
    if (!entry) throw new Error(`模型 ${problem.model} 未登记通用 ODE 右端函数，不支持 ${kind} 积分`);
    const task = entry.build(problem);
    return integrateOde({
        initial: task.initial,
        acceleration: task.acceleration,
        samples: task.samples,
        dt: task.dt,
        substeps,
        step: STEPPERS[kind],
        stop: task.stop,
        energy: task.energy
    });
}
