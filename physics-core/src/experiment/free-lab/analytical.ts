import type { Vector2D } from '../../types/common.js';
import type { ExperimentEvent, ExperimentTrack } from '../types.js';
import type { FreeLabConfig, FreeLabGroundConfig } from './config.js';
import { freeLabVec, springsOf, timeGrid } from './config.js';
import { constraintKindOf, dragCoefficient, gravityAcceleration } from './dynamics.js';
import type { FreeLabState } from './dynamics.js';
import { buildTracks } from './sampling.js';

/**
 * WP07 增量 2 — 自由实验台的**解析分支**（闭式解，零离散误差）
 *
 * 定位：自由实验台允许学生随便搭器材，绝大多数配置没有闭式解。但"误差对比"
 * 需要一个**独立于被测数值解**的参考真值，否则"精度对比"就变成自证。因此这里
 * 精确覆盖三类教学必用、且数学上确实可闭式求解的配置：
 *
 * | 分支 | 适用配置 | 闭式解 |
 * | --- | --- | --- |
 * | `static` | 全部物体被 `pin` 钉死 | 位置恒定 |
 * | `free-2d` / `axis-1d` | 单物体、不与地面接触、单弹簧（轴向共线） | 恒定重力 + 线性阻尼 + 线性弹簧 = 常系数线性 ODE，四种阻尼情形均有闭式解 |
 * | `friction-slide` | 单物体贴地滑行、无弹簧、无全局阻尼 | 匀减速 a = −μg，静止时刻 t* = v₀/(μg) 精确可求 |
 * | `two-body-impulse` | 两体在水平导轨上做一维碰撞（一端可为固定支座） | 匀速直线 + 瞬时冲量，碰撞时刻由相对位移/相对速度精确求出 |
 *
 * **不适配就明确拒绝**：任一适用条件不满足时返回 `ok: false` 与可读理由，
 * 由上层抛 `SolverUnavailableError`。不做"能算就算"的近似 —— 一旦解析解偷偷
 * 用了近似，它作为参考真值的价值就没了。
 *
 * 数值口径：
 *   - 采样时间 `t = i·duration/sampleCount`（i = 0..sampleCount，共 sampleCount+1 点），
 *     与引擎既有采样约定一致；
 *   - 阻尼弹簧的闭式解按 γ vs ω₀ 分欠阻尼/临界/过阻尼三支（临界附近 ±1e-9 相对量
 *     归入临界支，避免 1/ω_d 放大浮点误差）。
 */

/** 相对容差：判定"共线""贴地""零速度"等结构性条件 */
const REL_TOL = 1e-9;

/** 该分支的解析假设（写进 warnings，让学生看到"为什么这一支精确"） */
export type AnalyticalBranch = 'static' | 'free-2d' | 'axis-1d' | 'friction-slide' | 'two-body-impulse';

export type AnalyticalOutcome =
    | {
          readonly ok: true;
          readonly branch: AnalyticalBranch;
          readonly description: string;
          readonly tracks: readonly ExperimentTrack[];
          readonly events: readonly ExperimentEvent[];
          readonly assumptions: readonly string[];
      }
    | { readonly ok: false; readonly reason: string };

const near = (a: number, b: number, scale = 1): boolean =>
    Math.abs(a - b) <= REL_TOL * Math.max(1, Math.abs(a), Math.abs(b), scale);

/** 采样辅助：把 `t → 各体状态` 摊成轨迹 */
function sampleTracks(
    config: FreeLabConfig,
    times: readonly number[],
    sampleAt: (t: number) => { positions: Vector2D[]; velocities: Vector2D[]; accelerations: Vector2D[] }
): ExperimentTrack[] {
    const states: FreeLabState[] = [];
    const accelerations: Vector2D[][] = [];
    for (const t of times) {
        const sample = sampleAt(t);
        states.push({ positions: sample.positions, velocities: sample.velocities });
        accelerations.push(sample.accelerations);
    }
    return buildTracks(config, states, times, accelerations);
}

// ─────────────────────────────────────────────────────────────────────────────
// 一维轴向闭式解：m·s̈ = −K(s − L₀) − B·ṡ + m·a_ext
// ─────────────────────────────────────────────────────────────────────────────

interface AxisModel {
    readonly mass: number;
    /** 等效刚度 K = Σk（本分支只有单弹簧，等价于 k） */
    readonly stiffness: number;
    /** 等效阻尼 B = 弹簧轴向阻尼 + 全局线性阻尼 */
    readonly damping: number;
    /** 弹簧原长项 C = k·L₀（用于平衡位置） */
    readonly naturalForce: number;
    /** 外力（重力）沿轴向的分量 */
    readonly externalAcceleration: number;
}

interface AxisState {
    readonly s: number;
    readonly velocity: number;
    readonly acceleration: number;
}

/** 轴向闭式解（含无弹簧时的"阻尼 + 恒定外力"支） */
function axisStateAt(model: AxisModel, s0: number, v0: number, t: number): AxisState {
    const { mass, stiffness: K, damping: B, externalAcceleration: aExt } = model;

    if (!(K > 0)) {
        // 无弹簧：s̈ = aExt − (B/m)·ṡ
        if (!(B > 0)) {
            return {
                s: s0 + v0 * t + 0.5 * aExt * t * t,
                velocity: v0 + aExt * t,
                acceleration: aExt
            };
        }
        const lambda = B / mass;
        const vLimit = aExt / lambda;
        const expTerm = Math.exp(-lambda * t);
        const velocity = vLimit + (v0 - vLimit) * expTerm;
        return {
            s: s0 + vLimit * t + ((v0 - vLimit) * (1 - expTerm)) / lambda,
            velocity,
            acceleration: aExt - lambda * velocity
        };
    }

    const omega0 = Math.sqrt(K / mass);
    const gamma = B / (2 * mass);
    const sEq = (model.naturalForce + mass * aExt) / K;
    const u0 = s0 - sEq;

    // 分支判据：γ 与 ω₀ 的比值（临界附近归入临界支）
    const nearCritical = Math.abs(gamma - omega0) <= REL_TOL * Math.max(1, omega0);

    if (gamma === 0) {
        const u = u0 * Math.cos(omega0 * t) + (v0 / omega0) * Math.sin(omega0 * t);
        const ud = -u0 * omega0 * Math.sin(omega0 * t) + v0 * Math.cos(omega0 * t);
        return { s: sEq + u, velocity: ud, acceleration: -omega0 * omega0 * u };
    }

    if (gamma < omega0 && !nearCritical) {
        const omegaD = Math.sqrt(omega0 * omega0 - gamma * gamma);
        const a = u0;
        const b = (v0 + gamma * u0) / omegaD;
        const decay = Math.exp(-gamma * t);
        const cos = Math.cos(omegaD * t);
        const sin = Math.sin(omegaD * t);
        const u = decay * (a * cos + b * sin);
        const ud = decay * ((-gamma * a + b * omegaD) * cos + (-gamma * b - a * omegaD) * sin);
        return { s: sEq + u, velocity: ud, acceleration: -omega0 * omega0 * u - 2 * gamma * ud };
    }

    if (nearCritical) {
        const a = u0;
        const b = v0 + gamma * u0;
        const decay = Math.exp(-gamma * t);
        const u = (a + b * t) * decay;
        const ud = (b - gamma * (a + b * t)) * decay;
        return { s: sEq + u, velocity: ud, acceleration: -omega0 * omega0 * u - 2 * gamma * ud };
    }

    // 过阻尼：两个实指数
    const delta = Math.sqrt(gamma * gamma - omega0 * omega0);
    const r1 = -gamma + delta;
    const r2 = -gamma - delta;
    const a = (v0 - r2 * u0) / (r1 - r2);
    const b = u0 - a;
    const e1 = Math.exp(r1 * t);
    const e2 = Math.exp(r2 * t);
    const u = a * e1 + b * e2;
    const ud = a * r1 * e1 + b * r2 * e2;
    return { s: sEq + u, velocity: ud, acceleration: -omega0 * omega0 * u - 2 * gamma * ud };
}

// ─────────────────────────────────────────────────────────────────────────────
// 分支 1：全钉死
// ─────────────────────────────────────────────────────────────────────────────

function staticSolution(config: FreeLabConfig, times: readonly number[]): AnalyticalOutcome {
    const tracks = sampleTracks(config, times, () => ({
        positions: config.bodies.map(b => ({ ...b.position })),
        velocities: config.bodies.map(() => ({ x: 0, y: 0 })),
        accelerations: config.bodies.map(() => ({ x: 0, y: 0 }))
    }));
    return {
        ok: true,
        branch: 'static',
        description: '全部物体被 pin 约束固定，位置/速度恒为初值',
        tracks,
        events: [],
        assumptions: ['所有物体都有 pin 约束：外力由支座吸收，物体不动']
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 分支 2：贴地滑行（a = −μg，静止时刻精确）
// ─────────────────────────────────────────────────────────────────────────────

function frictionSlideSolution(
    config: FreeLabConfig,
    times: readonly number[],
    ground: FreeLabGroundConfig
): AnalyticalOutcome {
    const body = config.bodies[0];
    const g = -gravityAcceleration(config); // >0 时重力向下
    const mu = ground.friction;
    const vx0 = body.velocity.x;
    const x0 = body.position.x;
    const deceleration = -Math.sign(vx0) * mu * g;
    const stopTime = deceleration !== 0 ? Math.abs(vx0 / deceleration) : Number.POSITIVE_INFINITY;

    const stateAt = (t: number): Vector2D => {
        const tt = Math.min(t, stopTime);
        const x = x0 + vx0 * tt + 0.5 * deceleration * tt * tt;
        return { x, y: body.position.y };
    };
    const velocityAt = (t: number): Vector2D => {
        const tt = Math.min(t, stopTime);
        return { x: vx0 + deceleration * tt, y: 0 };
    };
    const accelerationAt = (t: number): Vector2D => ({
        x: t < stopTime ? deceleration : 0,
        y: 0
    });

    const tracks = sampleTracks(config, times, t => ({
        positions: [stateAt(t)],
        velocities: [velocityAt(t)],
        accelerations: [accelerationAt(t)]
    }));

    const events: ExperimentEvent[] = [];
    if (stopTime > 0 && stopTime <= config.time.duration) {
        const distance = Math.abs(x0 - stateAt(stopTime).x);
        events.push({
            t: stopTime,
            kind: 'rest',
            bodyIds: [body.id],
            description: '滑动摩擦使物体静止（此后静摩擦与重力水平分量平衡，位置不再变化）',
            data: { frictionCoefficient: mu, deceleration: Math.abs(deceleration), distance },
            resolution: 0
        });
    }

    return {
        ok: true,
        branch: 'friction-slide',
        description: '贴地滑行：a = −μg（恒定），静止时刻由 t* = v₀/(μg) 精确给出',
        tracks,
        events,
        assumptions: [
            '物体初始静止贴地（y = 地面 + 半径，法向速度 0）',
            '动摩擦因数恒定，无弹簧、无全局线性阻尼',
            '未考虑静摩擦阈值：速度归零后直接保持静止'
        ]
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 分支 3：单物体自由/轴向运动
// ─────────────────────────────────────────────────────────────────────────────

function singleBodySolution(config: FreeLabConfig, times: readonly number[]): AnalyticalOutcome {
    const body = config.bodies[0];
    const guide = constraintKindOf(config, body.id);
    const ground = config.environment.ground;
    const springs = springsOf(config, body.id);
    const g = -gravityAcceleration(config); // 正的重力大小
    const drag = dragCoefficient(config);

    // 3.1 贴地滑行
    if (ground.enabled) {
        const restY = ground.y + body.radius;
        const resting = near(body.position.y, restY, 1) && Math.abs(body.velocity.y) <= REL_TOL;
        if (resting) {
            if (springs.length > 0) {
                return {
                    ok: false,
                    reason: '贴地滑行的解析分支不支持弹簧（弹力的竖直分量会改变法向力与摩擦阈值），请改用 euler / rk4'
                };
            }
            if (drag > 0) {
                return {
                    ok: false,
                    reason: '贴地滑行的解析分支不支持全局线性阻尼（摩擦 + 阻尼同时存在时静止时刻无闭式解），请改用 euler / rk4'
                };
            }
            return frictionSlideSolution(config, times, ground);
        }
    }

    if (springs.length > 1) {
        return { ok: false, reason: '解析分支只支持单弹簧；多弹簧的轴向线性化未验证，请改用 euler / rk4' };
    }

    // 3.2 有弹簧：必须落在弹簧轴线上（否则轴向单位矢量随运动旋转，方程非线性）
    if (springs.length === 1) {
        const spring = springs[0];
        const d0 = freeLabVec.sub(body.position, spring.anchor);
        const length0 = freeLabVec.norm(d0);
        if (length0 < 1e-12) {
            return {
                ok: false,
                reason: '物体初始位置与弹簧锚点重合，弹簧方向未定义，闭式解无意义；请改用 euler / rk4'
            };
        }
        const axis: Vector2D = { x: d0.x / length0, y: d0.y / length0 };
        const v0 = body.velocity;
        const vParallel = freeLabVec.dot(v0, axis);
        const perpendicularSpeed = freeLabVec.norm(freeLabVec.sub(v0, freeLabVec.scale(axis, vParallel)));
        if (perpendicularSpeed > REL_TOL * Math.max(1, freeLabVec.norm(v0))) {
            return {
                ok: false,
                reason: '初速度有垂直于弹簧轴线的分量，弹簧会随之转向（非线性），闭式解不成立；请改用 euler / rk4'
            };
        }

        let externalAcceleration: number;
        if (guide === 'horizontal-guide') {
            if (Math.abs(axis.y) > REL_TOL * Math.max(1, Math.abs(axis.x))) {
                return {
                    ok: false,
                    reason: '水平导轨上的弹簧轴线不水平（导轨法向力会参与轴向平衡），闭式解不成立；请改用 euler / rk4'
                };
            }
            externalAcceleration = 0; // 导轨吸收重力
        } else {
            const gravityVector: Vector2D = { x: 0, y: -g };
            const gParallel = freeLabVec.dot(gravityVector, axis);
            const gPerpendicular = freeLabVec.norm(freeLabVec.sub(gravityVector, freeLabVec.scale(axis, gParallel)));
            if (gPerpendicular > REL_TOL * Math.max(1, g)) {
                return {
                    ok: false,
                    reason: '弹簧轴线不竖直且重力不为零：重力垂轴分量会让物体离开轴线（非线性），闭式解不成立；请改用 euler / rk4'
                };
            }
            externalAcceleration = gParallel;
        }

        const model: AxisModel = {
            mass: body.mass,
            stiffness: spring.stiffness,
            damping: spring.damping + drag,
            naturalForce: spring.stiffness * spring.naturalLength,
            externalAcceleration
        };

        const stateAt = (t: number) => axisStateAt(model, length0, vParallel, t);
        const samples = times.map(t => stateAt(t));
        const minExtension = Math.min(...samples.map(s => s.s));
        if (minExtension <= 0) {
            return {
                ok: false,
                reason: '物体在仿真时长内越过弹簧锚点（轴向位移过零），轴向单位矢量翻转，一维闭式解失效；请缩短时长或改用 euler / rk4'
            };
        }

        const tracks = sampleTracks(config, times, t => {
            const s = stateAt(t);
            return {
                positions: [freeLabVec.add(spring.anchor, freeLabVec.scale(axis, s.s))],
                velocities: [freeLabVec.scale(axis, s.velocity)],
                accelerations: [freeLabVec.scale(axis, s.acceleration)]
            };
        });

        return {
            ok: true,
            branch: 'axis-1d',
            description: '弹簧振子（轴向一维）：m·s̈ = −k(s−L₀) − b·ṡ + m·a_轴，按 γ 与 ω₀ 关系分四支闭式求解',
            tracks,
            events: [],
            assumptions: [
                '运动全程在弹簧轴线上（初速度与重力均沿轴或由导轨吸收）',
                '弹簧为线性胡克弹簧，阻尼为线性黏性阻尼',
                '物体不接触地面、不参与碰撞'
            ]
        };
    }

    // 3.3 无弹簧：2D（或导轨 1D）自由运动 + 线性阻尼
    const sampleAt = (t: number) => {
        const r0 = body.position;
        const v0 = body.velocity;
        if (guide === 'horizontal-guide') {
            const model: AxisModel = {
                mass: body.mass,
                stiffness: 0,
                damping: drag,
                naturalForce: 0,
                externalAcceleration: 0
            };
            const s = axisStateAt(model, r0.x, v0.x, t);
            return {
                position: { x: s.s, y: r0.y },
                velocity: { x: s.velocity, y: 0 },
                acceleration: { x: s.acceleration, y: 0 }
            };
        }
        if (drag === 0) {
            return {
                position: { x: r0.x + v0.x * t, y: r0.y + v0.y * t - 0.5 * g * t * t },
                velocity: { x: v0.x, y: v0.y - g * t },
                acceleration: { x: 0, y: -g }
            };
        }
        // 阻尼 + 重力：x 指数衰减，y 指数趋近终端速度
        const lambda = drag / body.mass;
        const decay = Math.exp(-lambda * t);
        const vLimitY = -g / lambda;
        const vx = v0.x * decay;
        const vy = vLimitY + (v0.y - vLimitY) * decay;
        return {
            position: {
                x: r0.x + (v0.x * (1 - decay)) / lambda,
                y: r0.y + vLimitY * t + ((v0.y - vLimitY) * (1 - decay)) / lambda
            },
            velocity: { x: vx, y: vy },
            acceleration: { x: -lambda * vx, y: -g - lambda * vy }
        };
    };

    // 地面检查：若时长内会触地，则闭式解不成立（触地是离散事件）
    if (ground.enabled) {
        const clearance = Math.min(...times.map(t => sampleAt(t).position.y - body.radius - ground.y));
        if (clearance <= 0) {
            return {
                ok: false,
                reason: '物体在仿真时长内触地（存在法向冲量与摩擦/反弹事件），闭式解不成立；请改用 euler / rk4'
            };
        }
    }

    const tracks = sampleTracks(config, times, t => {
        const s = sampleAt(t);
        return { positions: [s.position], velocities: [s.velocity], accelerations: [s.acceleration] };
    });

    return {
        ok: true,
        branch: 'free-2d',
        description:
            drag === 0
                ? '无耗散自由运动：x 匀速、y 匀变速（抛体/自由落体）'
                : '线性阻尼自由运动：v 指数衰减 + 重力终端速度',
        tracks,
        events: [],
        assumptions:
            drag === 0
                ? ['无阻尼、无弹簧、不接触地面、不碰撞：水平匀速 + 竖直匀变速']
                : ['线性阻尼 F=−cv、无弹簧、不接触地面、不碰撞']
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 分支 4：两体一维碰撞（瞬时冲量）
// ─────────────────────────────────────────────────────────────────────────────

function impulseSolution(config: FreeLabConfig, times: readonly number[]): AnalyticalOutcome {
    if (config.bodies.length !== 2) {
        return {
            ok: false,
            reason: `解析碰撞分支只支持两体（当前 ${config.bodies.length} 个物体）；多体碰撞的顺序与冲量耦合需数值求解，请改用 euler / rk4`
        };
    }
    if (config.springs.length > 0) {
        return { ok: false, reason: '碰撞解析分支不支持弹簧（碰撞时刻由非线性方程决定），请改用 euler / rk4' };
    }
    if (dragCoefficient(config) > 0) {
        return {
            ok: false,
            reason: '碰撞解析分支不支持全局线性阻尼（接近速度随时间衰减，碰撞时刻需解超越方程），请改用 euler / rk4'
        };
    }
    if (config.environment.ground.enabled) {
        return { ok: false, reason: '碰撞解析分支要求关闭地面（地面会额外引入法向冲量与摩擦），请改用 euler / rk4' };
    }

    const [bodyA, bodyB] = config.bodies;
    const guideA = constraintKindOf(config, bodyA.id);
    const guideB = constraintKindOf(config, bodyB.id);
    if (guideA !== 'horizontal-guide' && guideA !== 'pin') {
        return {
            ok: false,
            reason: `物体 ${bodyA.id} 需要水平导轨或固定支座约束（否则会竖直下落），请改用 euler / rk4`
        };
    }
    if (guideB !== 'horizontal-guide' && guideB !== 'pin') {
        return {
            ok: false,
            reason: `物体 ${bodyB.id} 需要水平导轨或固定支座约束（否则会竖直下落），请改用 euler / rk4`
        };
    }
    if (guideA === 'pin' && guideB === 'pin') {
        return { ok: false, reason: '两个物体都被钉死，之间不发生相对运动，无碰撞可解' };
    }

    const invMassA = guideA === 'pin' ? 0 : 1 / bodyA.mass;
    const invMassB = guideB === 'pin' ? 0 : 1 / bodyB.mass;
    const radiusSum = bodyA.radius + bodyB.radius;
    const dy = bodyB.position.y - bodyA.position.y;

    // 两圆碰撞的几何：|Δy| < r₁+r₂ 时才可能接触；接触时的水平间距为 √((r₁+r₂)²−Δy²)
    let contactX = Number.NaN;
    if (Math.abs(dy) < radiusSum) contactX = Math.sqrt(Math.max(0, radiusSum * radiusSum - dy * dy));

    const xA0 = bodyA.position.x;
    const xB0 = bodyB.position.x;
    const vA0 = guideA === 'pin' ? 0 : bodyA.velocity.x;
    const vB0 = guideB === 'pin' ? 0 : bodyB.velocity.x;
    const gap0 = Math.abs(xB0 - xA0) - contactX;
    const n = xB0 >= xA0 ? 1 : -1; // 接触法向：由 A 指向 B

    let collisionTime = Number.POSITIVE_INFINITY;
    let relativeSpeed = 0;
    if (Number.isFinite(contactX)) {
        if (gap0 <= 0) {
            return {
                ok: false,
                reason: '两物体初始已重叠，碰撞冲量的大小与方向依赖接触历史，闭式解不成立；请改用 euler / rk4'
            };
        }
        relativeSpeed = (vB0 - vA0) * n;
        if (relativeSpeed < 0) collisionTime = gap0 / -relativeSpeed;
    }

    const withinHorizon = collisionTime <= config.time.duration;
    const restitution = config.collisions.restitution;
    const impulse = withinHorizon ? (-(1 + restitution) * relativeSpeed) / (invMassA + invMassB) : 0;
    const vA1 = vA0 - impulse * invMassA * n;
    const vB1 = vB0 + impulse * invMassB * n;

    const positionA = (t: number): number => {
        if (!withinHorizon || t <= collisionTime) return xA0 + vA0 * t;
        return xA0 + vA0 * collisionTime + vA1 * (t - collisionTime);
    };
    const positionB = (t: number): number => {
        if (!withinHorizon || t <= collisionTime) return xB0 + vB0 * t;
        return xB0 + vB0 * collisionTime + vB1 * (t - collisionTime);
    };

    const tracks = sampleTracks(config, times, t => ({
        positions: [
            { x: positionA(t), y: bodyA.position.y },
            { x: positionB(t), y: bodyB.position.y }
        ],
        velocities: [
            { x: withinHorizon && t > collisionTime ? vA1 : vA0, y: 0 },
            { x: withinHorizon && t > collisionTime ? vB1 : vB0, y: 0 }
        ],
        accelerations: [
            { x: 0, y: 0 },
            { x: 0, y: 0 }
        ]
    }));

    const events: ExperimentEvent[] = [];
    if (withinHorizon) {
        events.push({
            t: collisionTime,
            kind: 'collision',
            bodyIds: [bodyA.id, bodyB.id],
            description: `一维碰撞：恢复系数 e=${restitution}，法向冲量 ${Math.abs(impulse).toFixed(6)} N·s`,
            data: {
                relativeSpeed,
                impulse: Math.abs(impulse),
                restitution,
                velocityABefore: vA0,
                velocityBBefore: vB0,
                velocityAAfter: vA1,
                velocityBAfter: vB1
            },
            resolution: 0
        });
    }

    return {
        ok: true,
        branch: 'two-body-impulse',
        description: '两体一维碰撞：碰撞前匀速直线，碰撞时刻由相对位移/相对速度精确求出，冲量按恢复系数施加',
        tracks,
        events,
        assumptions: [
            '两体分别在水平导轨/固定支座上，竖直方向无运动',
            '碰撞为瞬时冲量（接触时间忽略），碰撞后无第二次接触',
            '无弹簧、无阻尼、无地面'
        ]
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// 入口
// ─────────────────────────────────────────────────────────────────────────────

/**
 * 尝试求解析解。
 *
 * `ok: false` 时 `reason` 可直接进 `SolverUnavailableError` —— 必须是"为什么不适用"
 * 的物理/数学理由，而不是"还没实现"。
 */
export function solveAnalytical(config: FreeLabConfig): AnalyticalOutcome {
    const { times } = timeGrid(config);
    const bodies = config.bodies;
    const guideKinds = bodies.map(b => constraintKindOf(config, b.id));

    if (guideKinds.every(k => k === 'pin')) return staticSolution(config, times);

    if (bodies.length === 1) return singleBodySolution(config, times);

    if (config.collisions.enabled) return impulseSolution(config, times);

    return {
        ok: false,
        reason: `${bodies.length} 个物体且未开启碰撞：解析分支只覆盖单物体、两体一维碰撞、贴合滑行三类，请改用 euler / rk4`
    };
}
