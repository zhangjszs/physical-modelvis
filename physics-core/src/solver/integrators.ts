import type { Vector2D } from '../types/common.js';
import type { TrajectoryPoint } from '../types/result.js';

/**
 * WP07 — 可复用积分器最小集（Euler / RK4）
 *
 * 定位：这是**通用、零依赖、与具体模型解耦**的二阶常微分方程积分器，
 * 用于"同一 problem 换一种算法求解"的对照与教学误差演示。
 *
 * 状态约定与引擎一致：`x″ = a(t, x, v)`，y 轴向上为正，SI 单位。
 * 现有模型仍走各自的解析解 / 专属数值路径（见 solver/capabilities.ts）；
 * 本层只在调用方**显式**请求 `euler` / `rk4` 且该模型声明了右端函数
 * （见 solver/ode-models.ts）时介入，不会改变默认路径的任何一个数值。
 */

/** 二阶系统的瞬时状态 */
export interface OdeState {
    readonly t: number;
    readonly position: Vector2D;
    readonly velocity: Vector2D;
}

/** 右端函数：给定状态返回加速度 a(t, x, v) */
export type AccelerationFn = (state: OdeState) => Vector2D;

/**
 * 单步推进器。
 *
 * `dt` 为步长（s）；返回 t+dt 时刻的新状态。实现必须是无副作用的纯函数。
 */
export type StepperFn = (state: OdeState, dt: number, acceleration: AccelerationFn) => OdeState;

/** 显式欧拉：x_{n+1} = x_n + v_n·dt, v_{n+1} = v_n + a(x_n, v_n)·dt。一阶精度。 */
export const eulerStep: StepperFn = (state, dt, acceleration) => {
    const a = acceleration(state);
    return {
        t: state.t + dt,
        position: { x: state.position.x + state.velocity.x * dt, y: state.position.y + state.velocity.y * dt },
        velocity: { x: state.velocity.x + a.x * dt, y: state.velocity.y + a.y * dt }
    };
};

/** 经典四阶 Runge–Kutta（对二阶系统按 (x, v) 联立求解）。 */
export const rk4Step: StepperFn = (state, dt, acceleration) => {
    const { position: x, velocity: v, t } = state;
    const h = dt;
    const h2 = dt / 2;

    // k1
    const a1 = acceleration({ t, position: x, velocity: v });
    // k2
    const a2 = acceleration({
        t: t + h2,
        position: { x: x.x + v.x * h2, y: x.y + v.y * h2 },
        velocity: { x: v.x + a1.x * h2, y: v.y + a1.y * h2 }
    });
    // k3
    const a3 = acceleration({
        t: t + h2,
        position: { x: x.x + (v.x + a1.x * h2) * h2, y: x.y + (v.y + a1.y * h2) * h2 },
        velocity: { x: v.x + a2.x * h2, y: v.y + a2.y * h2 }
    });
    // k4
    const a4 = acceleration({
        t: t + h,
        position: { x: x.x + (v.x + a2.x * h2) * h, y: x.y + (v.y + a2.y * h2) * h },
        velocity: { x: v.x + a3.x * h, y: v.y + a3.y * h }
    });

    const ax = (a1.x + 2 * a2.x + 2 * a3.x + a4.x) / 6;
    const ay = (a1.y + 2 * a2.y + 2 * a3.y + a4.y) / 6;
    const vx = v.x + ax * h;
    const vy = v.y + ay * h;

    return {
        t: t + h,
        position: {
            x: x.x + (v.x + (a1.x + a2.x + a3.x) * (h2 / 3)) * h,
            y: x.y + (v.y + (a1.y + a2.y + a3.y) * (h2 / 3)) * h
        },
        velocity: { x: vx, y: vy }
    };
};

/** 由状态派生能量读数（可选；缺省则不写 energetic 字段）。 */
export type EnergyFn = (state: OdeState) => { kineticEnergy?: number; potentialEnergy?: number };

export interface IntegrateOdeOptions {
    /** 初始状态（t 通常为 0） */
    readonly initial: OdeState;
    /** 右端函数 a(t, x, v) */
    readonly acceleration: AccelerationFn;
    /** 输出样本数（含 t0）— 决定轨迹点数 */
    readonly samples: number;
    /** 相邻输出样本之间的物理时长（s） */
    readonly dt: number;
    /**
     * 每个输出间隔内的内部子步数（默认 1）。
     * 用于"同一 samples/dt 下比较算法精度"：子步越多，欧拉误差越小。
     */
    readonly substeps?: number;
    /** 单步推进器，默认 rk4Step */
    readonly step?: StepperFn;
    /** 事件终止（如落地）：返回 true 时立即停止并保留当前点 */
    readonly stop?: (state: OdeState) => boolean;
    /** 能量读数装饰器 */
    readonly energy?: EnergyFn;
}

/**
 * 按固定输出节拍积分，返回与 `TrajectoryPoint` 同构的轨迹。
 *
 * 语义细节（与既有模型对齐）：
 *   - 输出 t = 0, dt, 2dt, …，共 `samples` 点（若被 `stop` 截断则提前结束）；
 *   - `substeps > 1` 时，输出点仍落在整数倍 dt 上，内部用 dt/substeps 推进；
 *   - `stop` 在输出点判定，触发时把该点作为末点（轨迹不越过事件）。
 */
export function integrateOde(options: IntegrateOdeOptions): TrajectoryPoint[] {
    const { initial, acceleration, samples, dt, stop, energy } = options;
    const substeps = options.substeps ?? 1;
    const step = options.step ?? rk4Step;

    if (!Number.isInteger(samples) || samples < 2) throw new RangeError('samples 必须为 ≥2 的整数');
    if (!(dt > 0) || !Number.isFinite(dt)) throw new RangeError('dt 必须为正的有限数');
    if (!Number.isInteger(substeps) || substeps < 1) throw new RangeError('substeps 必须为 ≥1 的整数');

    const h = dt / substeps;
    const out: TrajectoryPoint[] = [];
    let state = initial;

    const push = (s: OdeState, a: Vector2D): void => {
        const e = energy ? energy(s) : {};
        out.push({
            t: s.t,
            position: { ...s.position },
            velocity: { ...s.velocity },
            acceleration: { ...a },
            ...(e.kineticEnergy !== undefined ? { kineticEnergy: e.kineticEnergy } : {}),
            ...(e.potentialEnergy !== undefined ? { potentialEnergy: e.potentialEnergy } : {})
        });
    };

    push(state, acceleration(state));
    if (stop?.(state)) return out;

    for (let i = 1; i < samples; i++) {
        for (let k = 0; k < substeps; k++) state = step(state, h, acceleration);
        push(state, acceleration(state));
        if (stop?.(state)) break;
    }
    return out;
}
