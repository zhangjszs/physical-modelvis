import type { Vector2D } from '../../types/common.js';
import type { ExperimentEvent, ExperimentTrack } from '../types.js';
import type { FreeLabConfig } from './config.js';
import { constraintOf, timeGrid } from './config.js';
import { derivative, forceAccelerations, initialState, pack, unpack } from './dynamics.js';
import type { FreeLabState } from './dynamics.js';
import { buildTracks } from './sampling.js';
import { integrateVector } from '../../solver/vector-integrator.js';
import type { VectorSolverKind } from '../../solver/vector-integrator.js';

/**
 * WP07 增量 2 — 自由实验台的**数值分支**（Euler / RK4 + 事件处理）
 *
 * 结构：连续部分（重力 + 弹簧 + 线性阻尼）交给通用向量积分器
 * （`solver/vector-integrator.ts`），离散部分（触地法向冲量 + 摩擦冲量、
 * 物体间碰撞冲量、约束投影）在**每个内部步之后**施加。
 *
 * 为什么事件放在内部步而不是输出步：事件时间分辨率等于内部步长 h = dt/substeps，
 * 加密子步会同时降低截断误差与事件时间误差，因此"提高 substeps 误差下降"这件事
 * 在带碰撞/触地的配置上同样成立（报告第 5 节给出实测收敛阶）。
 *
 * 事件模型（全部为冲量法，动量严格守恒）：
 *   - 触地：位置钳制到 `地面 y + 半径`，法向冲量 J_n = −(1+e)·m·v_n（v_n<0 时施加），
 *     切向冲量 |J_t| ≤ μ·J_n，且不超过把切向速度归零所需 —— 因此贴地滑行时
 *     等效减速度为 μg，且不会因冲量过冲而反向。
 *   - 物体碰撞：法向冲量 j = −(1+e)·v_rel,n /(1/m₁+1/m₂)，`pin` 物体视为无限质量
 *     （可当固定墙），位置按逆质量比例分离重叠。
 *   - 约束：`pin` 每步投影回初值位置且速度归零；`horizontal-guide` 每步把 y 与 v_y
 *     投影回初值（光滑导轨，无摩擦 —— 摩擦只由地面提供）。
 */

export interface NumericalSolution {
    readonly tracks: readonly ExperimentTrack[];
    readonly events: readonly ExperimentEvent[];
    readonly warnings: readonly string[];
    readonly stepCount: number;
}

interface EventContext {
    readonly config: FreeLabConfig;
    readonly events: ExperimentEvent[];
    /** 内部步长 h：事件时间分辨率（数值解的事件只能定位到内部步边界） */
    readonly stepSize: number;
    /** 上一步处于接触/重叠状态的物体与物体对，用于"只报一次事件"去抖 */
    readonly inContact: Set<string>;
    readonly overlappingPairs: Set<string>;
}

/** 约束投影：pin → 位置/速度归零；horizontal-guide → y 与 v_y 归零 */
function projectConstraints(config: FreeLabConfig, y: readonly number[]): number[] {
    const out = y.slice();
    config.bodies.forEach((body, i) => {
        const constraint = constraintOf(config, body.id);
        if (!constraint) return;
        if (constraint.kind === 'pin') {
            out[4 * i] = body.position.x;
            out[4 * i + 1] = body.position.y;
            out[4 * i + 2] = 0;
            out[4 * i + 3] = 0;
        } else {
            out[4 * i + 1] = body.position.y;
            out[4 * i + 3] = 0;
        }
    });
    return out;
}

/** 触地：法向冲量 + 摩擦冲量 + 位置钳制 */
function applyGroundContacts(config: FreeLabConfig, y: number[], time: number, ctx: EventContext): void {
    const ground = config.environment.ground;
    if (!ground.enabled) return;

    config.bodies.forEach((body, i) => {
        if (constraintOf(config, body.id)) return; // 有约束的物体由约束提供支撑
        const yi = 4 * i + 1;
        const clearance = y[yi] - body.radius - ground.y;
        if (clearance > 0) {
            ctx.inContact.delete(body.id);
            return;
        }
        y[yi] = ground.y + body.radius; // 位置钳制（消除穿透）
        const vyBefore = y[yi + 2];
        if (vyBefore < 0) {
            const normalImpulse = -(1 + ground.restitution) * body.mass * vyBefore;
            y[yi + 2] = -ground.restitution * vyBefore;
            // 摩擦冲量：不超过 μ·J_n，也不超过把切向速度归零所需
            const maxFrictionImpulse = ground.friction * normalImpulse;
            const stopImpulse = Math.abs(y[yi + 1]) * body.mass;
            const frictionImpulse = Math.min(maxFrictionImpulse, stopImpulse);
            y[yi + 1] -= Math.sign(y[yi + 1]) * (frictionImpulse / body.mass);

            if (!ctx.inContact.has(body.id)) {
                ctx.inContact.add(body.id);
                ctx.events.push({
                    t: time,
                    kind: 'ground-contact',
                    bodyIds: [body.id],
                    description: `触地：法向速度 ${vyBefore.toFixed(6)} m/s，恢复系数 ${ground.restitution}`,
                    data: {
                        impactSpeed: -vyBefore,
                        normalImpulse,
                        frictionImpulse,
                        restitution: ground.restitution,
                        frictionCoefficient: ground.friction
                    },
                    resolution: ctx.stepSize
                });
            }
        }
    });
}

/** 物体间碰撞：法向冲量 + 位置分离（pin 视为无限质量） */
function applyBodyCollisions(config: FreeLabConfig, y: number[], time: number, ctx: EventContext): void {
    if (!config.collisions.enabled || config.bodies.length < 2) return;
    const restitution = config.collisions.restitution;

    for (let i = 0; i < config.bodies.length; i++) {
        for (let j = i + 1; j < config.bodies.length; j++) {
            const bodyA = config.bodies[i];
            const bodyB = config.bodies[j];
            const pinA = constraintOf(config, bodyA.id)?.kind === 'pin';
            const pinB = constraintOf(config, bodyB.id)?.kind === 'pin';
            const invMassA = pinA ? 0 : 1 / bodyA.mass;
            const invMassB = pinB ? 0 : 1 / bodyB.mass;
            const invSum = invMassA + invMassB;
            if (invSum === 0) continue; // 两个固定物体永不碰撞

            const dx = y[4 * j] - y[4 * i];
            const dy = y[4 * j + 1] - y[4 * i + 1];
            const distance = Math.hypot(dx, dy);
            const minDistance = bodyA.radius + bodyB.radius;
            const pairKey = `${bodyA.id}|${bodyB.id}`;
            if (distance >= minDistance) {
                ctx.overlappingPairs.delete(pairKey);
                continue;
            }

            // 完全重合时法向未定义：按 id 字典序取 +x，保证跨运行确定
            const nx = distance > 0 ? dx / distance : 1;
            const ny = distance > 0 ? dy / distance : 0;

            const relativeNormalSpeed = (y[4 * j + 2] - y[4 * i + 2]) * nx + (y[4 * j + 3] - y[4 * i + 3]) * ny;
            let impulse = 0;
            if (relativeNormalSpeed < 0) {
                impulse = (-(1 + restitution) * relativeNormalSpeed) / invSum;
                y[4 * i + 2] -= impulse * invMassA * nx;
                y[4 * i + 3] -= impulse * invMassA * ny;
                y[4 * j + 2] += impulse * invMassB * nx;
                y[4 * j + 3] += impulse * invMassB * ny;
            }

            // 位置分离（按逆质量比例，避免下一step重复穿透）
            const penetration = minDistance - distance;
            const correction = penetration / invSum;
            y[4 * i] -= correction * invMassA * nx;
            y[4 * i + 1] -= correction * invMassA * ny;
            y[4 * j] += correction * invMassB * nx;
            y[4 * j + 1] += correction * invMassB * ny;

            if (!ctx.overlappingPairs.has(pairKey)) {
                ctx.overlappingPairs.add(pairKey);
                ctx.events.push({
                    t: time,
                    kind: 'collision',
                    bodyIds: [bodyA.id, bodyB.id],
                    description: `物体碰撞：法向相对速度 ${relativeNormalSpeed.toFixed(6)} m/s，恢复系数 ${restitution}`,
                    data: {
                        relativeNormalSpeed,
                        impulse: Math.abs(impulse),
                        restitution,
                        penetration
                    },
                    resolution: ctx.stepSize
                });
            }
        }
    }
}

/** 单步事件处理（约束 → 触地 → 碰撞 → 约束复投影） */
function applyEvents(config: FreeLabConfig, y0: readonly number[], time: number, ctx: EventContext): number[] {
    const y = projectConstraints(config, y0);
    applyGroundContacts(config, y, time, ctx);
    applyBodyCollisions(config, y, time, ctx);
    return projectConstraints(config, y);
}

/**
 * 报告用加速度：与采样轨迹**自洽**的净加速度。
 *
 * 力模型不知道支座/地面反力，直接输出会把"静止在地面上"画成 a = −g。故：
 *   - `pin` → 0；
 *   - 水平导轨 / 贴地支撑 → 竖直分量归零；
 *   - 其余取力模型加速度。
 */
function reportAccelerations(config: FreeLabConfig, state: FreeLabState): Vector2D[] {
    const force = forceAccelerations(config, state);
    const ground = config.environment.ground;
    return config.bodies.map((body, i) => {
        const constraint = constraintOf(config, body.id);
        if (constraint?.kind === 'pin') return { x: 0, y: 0 };
        if (constraint?.kind === 'horizontal-guide') return { x: force[i].x, y: 0 };
        if (ground.enabled && state.positions[i].y - body.radius - ground.y <= 1e-12) {
            return { x: force[i].x, y: 0 };
        }
        return { x: force[i].x, y: force[i].y };
    });
}

/**
 * 用通用向量积分器求解自由实验台。
 *
 * @param kind `euler`（一阶）或 `rk4`（四阶）
 * @param substeps 每个输出间隔的内部子步数（≥1）
 */
export function solveFreeLabNumerical(
    config: FreeLabConfig,
    kind: VectorSolverKind,
    substeps: number
): NumericalSolution {
    const grid = timeGrid(config);
    const samples = config.time.sampleCount + 1;
    const ctx: EventContext = {
        config,
        events: [],
        stepSize: grid.dt / substeps,
        inContact: new Set<string>(),
        overlappingPairs: new Set<string>()
    };
    const h = grid.dt / substeps;

    const integrated = integrateVector({
        y0: pack(initialState(config)),
        derivative: y => derivative(config, y),
        kind,
        dt: grid.dt,
        samples,
        substeps,
        onStep: (y, time) => applyEvents(config, y, time, ctx)
    });

    const states = integrated.states.map(state => unpack(state));
    const accelerations = states.map(state => reportAccelerations(config, state));
    const tracks = buildTracks(config, states, integrated.times, accelerations);

    const warnings: string[] = [
        `${kind.toUpperCase()} 数值解（substeps=${substeps}，内部步长 ${h.toExponential(3)} s）：截断误差随步长下降，不等同解析解`,
        `事件（触地/碰撞）在内部步边界判定，时间分辨率 = ${h.toExponential(3)} s`
    ];
    if (kind === 'euler') {
        warnings.push('显式欧拉为一阶方法：振动/长时间演化会单调漂移能量，仅用于算法对比教学');
    }

    if (ctx.events.length === 0 && (config.environment.ground.enabled || config.collisions.enabled)) {
        warnings.push('本配置在仿真时长内未触发触地或碰撞事件');
    }

    return {
        tracks,
        events: ctx.events,
        warnings,
        stepCount: integrated.stepCount
    };
}
