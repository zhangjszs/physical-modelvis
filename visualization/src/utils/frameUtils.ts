import { sampleEventSegment, type EventSide } from '../scientific/eventSegmentSampler';
import type { SimulationResult, TrajectoryPoint } from 'physics-core';

/** 查找首轨上首个不早于目标时刻的样本，末端夹取；用于定位和单步。 */
export function findFrameIndex(trajectories: TrajectoryPoint[][], t: number): number {
    const points = trajectories[0];
    return points?.length ? findSampleIndex(points, t) : 0;
}

function findSampleIndex(points: TrajectoryPoint[], t: number): number {
    let lo = 0;
    let hi = points.length - 1;
    while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (points[mid]!.t < t) lo = mid + 1;
        else hi = mid;
    }
    return lo;
}

/** 在两个帧之间插值 */
export function interpolateFrame(p0: TrajectoryPoint, p1: TrajectoryPoint, t: number): TrajectoryPoint {
    if (p0.t === p1.t) return p0;
    const alpha = (t - p0.t) / (p1.t - p0.t);
    return {
        t,
        position: {
            x: p0.position.x + alpha * (p1.position.x - p0.position.x),
            y: p0.position.y + alpha * (p1.position.y - p0.position.y)
        },
        velocity: {
            x: p0.velocity.x + alpha * (p1.velocity.x - p0.velocity.x),
            y: p0.velocity.y + alpha * (p1.velocity.y - p0.velocity.y)
        },
        acceleration:
            p0.acceleration && p1.acceleration
                ? {
                      x: p0.acceleration.x + alpha * (p1.acceleration.x - p0.acceleration.x),
                      y: p0.acceleration.y + alpha * (p1.acceleration.y - p0.acceleration.y)
                  }
                : p0.acceleration,
        kineticEnergy:
            p0.kineticEnergy != null && p1.kineticEnergy != null
                ? p0.kineticEnergy + alpha * (p1.kineticEnergy - p0.kineticEnergy)
                : p0.kineticEnergy,
        potentialEnergy:
            p0.potentialEnergy != null && p1.potentialEnergy != null
                ? p0.potentialEnergy + alpha * (p1.potentialEnergy - p0.potentialEnergy)
                : p0.potentialEnergy
    };
}

/**
 * 按各轨时间戳获取播放帧。越界时返回端点；重复时刻精确命中首个样本，
 * 刚越过时从最后一个同时间样本插值。缺轨或非有限时刻返回 null。
 */
export function getFrame(result: SimulationResult | null, t: number, trajectoryIndex = 0): TrajectoryPoint | null {
    const points = result?.trajectories[trajectoryIndex];
    if (!points?.length || !Number.isFinite(t)) return null;

    const eventS = collisionEventTime(result);
    if (eventS !== undefined) return sampleCollisionTrack(points, Math.max(t, points[0]!.t), eventS)?.sample ?? null;

    const rightIndex = findSampleIndex(points, t);
    const right = points[rightIndex]!;
    if (rightIndex === 0 || t >= right.t) return right;
    const left = points[rightIndex - 1]!;
    return interpolateFrame(left, right, t);
}

/** Engine diagnostics are exact; keyframe descriptions round velocities for presentation only. */
export function collisionEventTime(result: SimulationResult | null): number | undefined {
    const model = result?.meta?.model;
    if (model !== 'collision-elastic' && model !== 'collision-inelastic') return undefined;
    const eventS = result?.diagnostics?.maxValues['collisionTime'];
    const track = result?.trajectories[0];
    return eventS !== undefined &&
        Number.isFinite(eventS) &&
        track?.length &&
        eventS >= track[0]!.t &&
        eventS <= track.at(-1)!.t
        ? eventS
        : undefined;
}

export function sampleCollisionTrack(
    points: readonly TrajectoryPoint[],
    t: number,
    eventS: number,
    side: EventSide = 'after'
) {
    // Both sides of this specific engine model are uniform-motion segments.
    return sampleEventSegment(points, t, eventS, side, interpolateFrame, (from, timeS) => ({
        ...from,
        t: timeS,
        position: {
            x: from.position.x + from.velocity.x * (timeS - from.t),
            y: from.position.y + from.velocity.y * (timeS - from.t)
        }
    }));
}

/** 获取总时长 */
export function getTotalDuration(trajectories: TrajectoryPoint[][]): number {
    if (!trajectories[0] || trajectories[0].length === 0) return 0;
    const points = trajectories[0];
    return points[points.length - 1]!.t;
}

/**
 * 静态图表/工具场景的演示时间轴长度（秒）。
 * 这类场景的模型只输出一个静止占位点（totalDuration=0），播放按钮和时间轴原本永远停在 0；
 * 统一给一个短演示轴，让 2D 板书的装饰性扫描点、读数随时间变化的场景可播放。
 * 这是纯展示层时长，不参与任何物理计算。
 */
export const STATIC_SCENE_DEMO_DURATION_S = 6;

/**
 * 低于该时长的轨迹视为静态占位（如安培力模型输出 7e-11s、霍尔元件 1e-6s）；
 * 真实短时仿真（电磁复合场/磁场 0.01s）仍保留引擎时长，避免改变其物理时间轴。
 */
export const MIN_PLAYABLE_DURATION_S = 1e-4;

/** 播放控件使用的时长：有真实运动轨迹用引擎时长，静态/近零时长回退到演示时长 */
export function getPlaybackDuration(trajectories: TrajectoryPoint[][], state?: DemoState): number {
    const demo = state && configuredDemoDuration(state);
    if (demo !== undefined) return demo;
    const total = getTotalDuration(trajectories);
    return total >= MIN_PLAYABLE_DURATION_S ? total : STATIC_SCENE_DEMO_DURATION_S;
}

/** 获取时间步长 */
export function getTimeStep(trajectories: TrajectoryPoint[][]): number {
    if (!trajectories[0] || trajectories[0].length < 2) return 0.01;
    return trajectories[0][1]!.t - trajectories[0][0]!.t;
}

type DemoState = { currentScene: string; parameters: Record<string, number> };
const demoScenes = new Set(['water-diffraction', 'hologram', 'oil-film', 'electron-diffraction', 'bohr-orbit']);

/** 扫描横坐标与单帧占位点不代表经过时间。仅这些场景使用配置的展示时长。 */
export function configuredDemoDuration({ currentScene, parameters }: DemoState) {
    const seconds = parameters['duration'];
    return demoScenes.has(currentScene) && seconds !== undefined && Number.isFinite(seconds) && seconds > 0
        ? seconds
        : undefined;
}

/**
 * 时间读数的小数位数 — 随总时长自适应。
 *
 * 磁场 (0.3 s) / 电磁复合场 (0.1 s) / 互感 (0.2 s) 的单步是 1e-4~3e-4 s,
 * 固定两位小数会把一步显示成 `0.00`, 被误判为「单步无效」。亚秒场景至少
 * 保留到能看见引擎采样步的位数 (总时长量级 + 3 位)。
 */
export function playbackTimeDecimals(totalS: number | null | undefined): number {
    if (totalS == null || !Number.isFinite(totalS) || totalS <= 0) return 2;
    if (totalS >= 1) return 2;
    return Math.min(6, Math.ceil(-Math.log10(totalS)) + 3);
}

/**
 * 统一的播放时间读数：`t = 2.50 / 5.00 s`。
 *
 * 画布板书与播放控件共用同一格式与同一个总时长来源(播放计划), 避免同屏出现
 * 「当前 / 总长 / 另一位小数」三种写法。`total` 不可用时返回 `t = —`。
 */
export function formatPlaybackClock(currentS: number, totalS: number | null | undefined): string {
    if (totalS == null || !Number.isFinite(totalS) || totalS <= 0) return 't = —';
    const current = Number.isFinite(currentS) ? Math.min(Math.max(0, currentS), totalS) : 0;
    const digits = playbackTimeDecimals(totalS);
    return `t = ${current.toFixed(digits)} / ${totalS.toFixed(digits)} s`;
}

/**
 * 板书 HUD 里的秒值读数 (如 `t` 行) — 与播放控件同一精度, 但不低于 3 位。
 *
 * 磁场 / 电磁复合场 / 互感这类亚秒场景固定 `toFixed(3)` 时, 亚毫秒单步
 * (1e-4~3e-4 s) 仍显示 `0.000 s`; 这里按总时长加深到与控件一致 (0.1 s → 4 位),
 * 常规场景 (总时长 ≥ 1 s) 仍是最少 3 位, 不改变既有观感。
 */
export function formatBoardSeconds(currentS: number, totalS?: number | null): string {
    const digits = Math.max(3, playbackTimeDecimals(totalS));
    const value = Number.isFinite(currentS) ? currentS : 0;
    return `${value.toFixed(digits)} s`;
}
