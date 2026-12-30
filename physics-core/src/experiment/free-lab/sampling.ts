import type { Vector2D } from '../../types/common.js';
import type { TrajectoryPoint } from '../../types/result.js';
import type { FreeLabConfig } from './config.js';
import { freeLabVec, springsOf } from './config.js';
import type { FreeLabState } from './dynamics.js';
import { potentialReferenceY, springExtensions } from './dynamics.js';
import type { ExperimentTrack } from '../types.js';

/**
 * WP07 增量 2 — 轨迹点装配（解析解与数值解共用）
 *
 * 只做一件事：把"某一时刻各体状态 + 该体加速度"摊成 `TrajectoryPoint`，
 * 并给每条轨迹配该体自己的动能/势能（两者之和 = 系统总机械能，供诊断层直接相加，
 * 避免渲染层各算一套能量公式）。
 *
 * 能量归属口径：
 *   - 动能：只算该体 ½mv²；
 *   - 重力势能：该体 m·g·(y − y_ref)，y_ref 取地面（无地面取 0）；
 *   - 弹性势能：弹簧 ½k·Δx² **记在弹簧所连接的物体上**（一弹簧只连一个体，
 *     所以不重复计算）。
 */

/** 单个物体的轨迹点（含能量拆分） */
export function bodyTrajectoryPoint(
    config: FreeLabConfig,
    state: FreeLabState,
    index: number,
    time: number,
    acceleration: Vector2D
): TrajectoryPoint {
    const body = config.bodies[index];
    const position = { ...state.positions[index] };
    const velocity = { ...state.velocities[index] };
    const speed = freeLabVec.norm(velocity);
    const gravity = config.environment.gravity.enabled ? config.environment.gravity.value : 0;

    let potential = gravity === 0 ? 0 : body.mass * gravity * (position.y - potentialReferenceY(config));
    if (config.springs.length > 0) {
        const extensions = springExtensions(config, state);
        springsOf(config, body.id).forEach(spring => {
            const k = config.springs.findIndex(s => s.id === spring.id);
            const extension = extensions[k] ?? 0;
            potential += 0.5 * spring.stiffness * extension * extension;
        });
    }

    return {
        t: time,
        position,
        velocity,
        acceleration: { ...acceleration },
        kineticEnergy: 0.5 * body.mass * speed * speed,
        potentialEnergy: potential
    };
}

/** 由逐体状态序列装配轨迹（`states[i]` 为第 i 个输出点，长度与 `times` 相同） */
export function buildTracks(
    config: FreeLabConfig,
    states: readonly FreeLabState[],
    times: readonly number[],
    accelerations: readonly (readonly Vector2D[])[]
): ExperimentTrack[] {
    return config.bodies.map((body, bodyIndex) => ({
        bodyId: body.id,
        points: states.map((state, i) =>
            bodyTrajectoryPoint(config, state, bodyIndex, times[i], accelerations[i][bodyIndex])
        )
    }));
}
