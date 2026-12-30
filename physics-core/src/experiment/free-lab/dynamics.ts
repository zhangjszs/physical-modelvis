import type { Vector2D } from '../../types/common.js';
import type { FreeLabConfig } from './config.js';
import { constraintOf, freeLabVec, springsOf } from './config.js';

/**
 * WP07 增量 2 — 自由实验台动力学层
 *
 * 只做三件事：把配置摊平成状态、由状态算加速度、由状态算守恒量。
 * 一切求解（解析 / Euler / RK4）都从这里取方程，**不重复写公式** ——
 * 否则"切换算法"变成"换一套物理"，误差对比就失去意义。
 *
 * 状态向量约定（`pack`/`unpack`）：每个物体 4 个数 `[x, y, vx, vy]`，
 * 物体顺序与 `config.bodies` 一致。这个扁平表示既给通用向量积分器用，
 * 也给事件处理（触地、碰撞冲量）用，避免两套状态互相转换出错。
 */

/** 低于该长度视为"物体恰在锚点上"，弹簧方向未定义（按零力处理，见 AGENTS 的零向量约定） */
const ZERO_LENGTH_EPS = 1e-12;

export interface FreeLabState {
    readonly positions: readonly Vector2D[];
    readonly velocities: readonly Vector2D[];
}

/** 初始状态（含约束投影：pin 的速度归零） */
export function initialState(config: FreeLabConfig): FreeLabState {
    const positions = config.bodies.map(b => ({ ...b.position }));
    const velocities = config.bodies.map(b => {
        const c = constraintOf(config, b.id);
        return c?.kind === 'pin' ? { x: 0, y: 0 } : { ...b.velocity };
    });
    return { positions, velocities };
}

/** 状态 → 扁平向量 `[x0,y0,vx0,vy0, x1,...]` */
export function pack(state: FreeLabState): number[] {
    const out: number[] = [];
    for (let i = 0; i < state.positions.length; i++) {
        out.push(state.positions[i].x, state.positions[i].y, state.velocities[i].x, state.velocities[i].y);
    }
    return out;
}

/** 扁平向量 → 状态 */
export function unpack(y: readonly number[]): FreeLabState {
    const n = y.length / 4;
    const positions: Vector2D[] = [];
    const velocities: Vector2D[] = [];
    for (let i = 0; i < n; i++) {
        positions.push({ x: y[4 * i], y: y[4 * i + 1] });
        velocities.push({ x: y[4 * i + 2], y: y[4 * i + 3] });
    }
    return { positions, velocities };
}

/** 环境重力加速度（竖直分量，m/s²；关闭时为 0） */
export function gravityAcceleration(config: FreeLabConfig): number {
    return config.environment.gravity.enabled ? -config.environment.gravity.value : 0;
}

/** 全局线性阻尼系数 c (kg/s)；关闭时为 0 */
export function dragCoefficient(config: FreeLabConfig): number {
    return config.environment.damping.enabled ? config.environment.damping.coefficient : 0;
}

/**
 * 每个物体受到的**力模型**加速度（重力 + 线性阻尼 + 弹簧），不含地面/碰撞/导轨反力。
 *
 * 约束在此被处理为"该方向加速度被支座吃掉"：
 *   - `pin`：整体系被钉死，加速度 0；
 *   - `horizontal-guide`：竖直加速度 0（导轨提供法向力）。
 * 地面与碰撞是**离散事件**，由求解器在步进后施加冲量，不在这里表达
 * —— 混进来会让 RK4 的中间级在"半接触"状态下取到不存在的力。
 */
export function forceAccelerations(config: FreeLabConfig, state: FreeLabState): Vector2D[] {
    const gy = gravityAcceleration(config);
    const c = dragCoefficient(config);

    return config.bodies.map((body, i) => {
        const constraint = constraintOf(config, body.id);
        const v = state.velocities[i];
        if (constraint?.kind === 'pin') return { x: 0, y: 0 };

        let ax = (-c * v.x) / body.mass;
        let ay = gy + (-c * v.y) / body.mass;

        for (const spring of springsOf(config, body.id)) {
            const d = freeLabVec.sub(state.positions[i], spring.anchor);
            const len = freeLabVec.norm(d);
            if (len < ZERO_LENGTH_EPS) continue; // 方向未定义 → 不施加力（避免 NaN）
            const u = { x: d.x / len, y: d.y / len };
            const extension = len - spring.naturalLength;
            const radialSpeed = freeLabVec.dot(v, u);
            const magnitude = spring.stiffness * extension + spring.damping * radialSpeed;
            ax += (-magnitude * u.x) / body.mass;
            ay += (-magnitude * u.y) / body.mass;
        }

        if (constraint?.kind === 'horizontal-guide') ay = 0;
        return { x: ax, y: ay };
    });
}

/** 右端函数：`y′ = [v, a(y)]`，供通用向量积分器使用 */
export function derivative(config: FreeLabConfig, y: readonly number[]): number[] {
    const state = unpack(y);
    const accelerations = forceAccelerations(config, state);
    const out: number[] = [];
    for (let i = 0; i < state.positions.length; i++) {
        out.push(state.velocities[i].x, state.velocities[i].y, accelerations[i].x, accelerations[i].y);
    }
    return out;
}

/** 弹簧伸长量（未使用弹簧时返回空数组，顺序同 `config.springs`） */
export function springExtensions(config: FreeLabConfig, state: FreeLabState): number[] {
    return config.springs.map(spring => {
        const index = config.bodies.findIndex(b => b.id === spring.body);
        if (index < 0) return 0;
        const d = freeLabVec.sub(state.positions[index], spring.anchor);
        return freeLabVec.norm(d) - spring.naturalLength;
    });
}

/** 系统总动能 (J) */
export function kineticEnergyOf(config: FreeLabConfig, state: FreeLabState): number {
    let sum = 0;
    for (let i = 0; i < config.bodies.length; i++) {
        const speed = freeLabVec.norm(state.velocities[i]);
        sum += 0.5 * config.bodies[i].mass * speed * speed;
    }
    return sum;
}

/** 势能基准高度：有地面时取地面，否则取 y = 0（与既有模型 `PE = mgh` 口径一致） */
export function potentialReferenceY(config: FreeLabConfig): number {
    return config.environment.ground.enabled ? config.environment.ground.y : 0;
}

/** 系统总势能 (J)：重力势能 + 弹簧弹性势能 */
export function potentialEnergyOf(config: FreeLabConfig, state: FreeLabState): number {
    const gy = -gravityAcceleration(config); // 取正值 g
    const yRef = potentialReferenceY(config);
    let sum = 0;
    for (let i = 0; i < config.bodies.length; i++) {
        if (gy !== 0) sum += config.bodies[i].mass * gy * (state.positions[i].y - yRef);
    }
    const extensions = springExtensions(config, state);
    config.springs.forEach((spring, i) => {
        sum += 0.5 * spring.stiffness * extensions[i] * extensions[i];
    });
    return sum;
}

/** 系统总动量 (kg·m/s) */
export function momentumOf(config: FreeLabConfig, state: FreeLabState): Vector2D {
    let px = 0;
    let py = 0;
    for (let i = 0; i < config.bodies.length; i++) {
        px += config.bodies[i].mass * state.velocities[i].x;
        py += config.bodies[i].mass * state.velocities[i].y;
    }
    return { x: px, y: py };
}

/** 系统总机械能 (J) */
export function totalEnergyOf(config: FreeLabConfig, state: FreeLabState): number {
    return kineticEnergyOf(config, state) + potentialEnergyOf(config, state);
}

/** 某物体的约束类型（便于求解器分支判断） */
export function constraintKindOf(config: FreeLabConfig, bodyId: string): 'pin' | 'horizontal-guide' | undefined {
    return constraintOf(config, bodyId)?.kind;
}

/** 物体质量（按 id 查；不存在抛错，避免静默 0 质量） */
export function massOf(config: FreeLabConfig, bodyId: string): number {
    const body = config.bodies.find(b => b.id === bodyId);
    if (!body) throw new Error(`物体不存在：${bodyId}`);
    return body.mass;
}
