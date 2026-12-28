import type { SimulationResult } from 'physics-core';
import type { PlaybackPlan } from './playbackPlan';

/**
 * 场景播放策略注册表。
 *
 * 每个场景先按播放计划归类(A–E), 再决定交给哪一条控制器:
 *   - `pendulum` / `collision` / `projectile`: 有专用帧读取器的托管场景;
 *   - `generic`: 其他有轨迹或教学演示时间轴的场景, 只托管时钟, 帧由渲染层按时间采样;
 *   - `legacy`: 三个回退开关关闭时交还旧播放路径(保留至验收后);
 *   - `disabled`: 静态示意场景, 不提供播放。
 */
export type ScenePlaybackMode = 'pendulum' | 'collision' | 'projectile' | 'generic' | 'legacy' | 'disabled';

export interface PlaybackFlags {
    pendulum: boolean;
    collision: boolean;
    projectile: boolean;
}

/** 专用托管场景 → 回退开关。没有专用帧读取器的场景一律走 generic。 */
const SPECIALIZED_MODES = {
    'simple-pendulum': 'pendulum',
    collision: 'collision',
    projectile: 'projectile'
} as const satisfies Record<string, ScenePlaybackMode>;

export function resolveScenePlaybackMode(
    sceneId: string,
    model: string | undefined,
    plan: PlaybackPlan | undefined,
    flags: PlaybackFlags
): ScenePlaybackMode {
    if (!plan || !plan.playable) return 'disabled';
    const specialized = SPECIALIZED_MODES[sceneId as keyof typeof SPECIALIZED_MODES];
    if (specialized === undefined) return 'generic';
    if (specialized === 'pendulum') return flags.pendulum ? 'pendulum' : 'legacy';
    if (specialized === 'collision')
        return model === 'collision-elastic' || model === 'collision-inelastic'
            ? flags.collision
                ? 'collision'
                : 'legacy'
            : 'generic';
    return model === 'projectile' ? (flags.projectile ? 'projectile' : 'legacy') : 'generic';
}

/** 托管场景的帧标识: 专用场景沿用原 sceneId, 其余场景带 `generic:` 前缀。 */
export type ManagedSceneKey = 'simple-pendulum' | 'projectile' | 'collision' | `generic:${string}`;

export function frameSceneId(sceneId: string, mode: ScenePlaybackMode): ManagedSceneKey {
    if (mode === 'pendulum') return 'simple-pendulum';
    if (mode === 'collision') return 'collision';
    if (mode === 'projectile') return 'projectile';
    return `generic:${sceneId}`;
}

export function isManagedMode(mode: ScenePlaybackMode): boolean {
    return mode === 'pendulum' || mode === 'collision' || mode === 'projectile' || mode === 'generic';
}

/** 供诊断与报表使用的模式说明。 */
export function describePlaybackMode(mode: ScenePlaybackMode): string {
    switch (mode) {
        case 'pendulum':
            return '托管 · 单摆专用帧';
        case 'collision':
            return '托管 · 碰撞事件时间轴';
        case 'projectile':
            return '托管 · 抛体专用帧';
        case 'generic':
            return '托管 · 通用时间轴';
        case 'legacy':
            return '旧播放路径(回退开关)';
        case 'disabled':
            return '静态示意 · 无播放';
    }
}

/** 判断结果是否落在托管时间轴上(仅用于诊断与测试)。 */
export function isTimelineManaged(result: SimulationResult | null, plan: PlaybackPlan | undefined): boolean {
    return !!result && !!plan && plan.playable;
}
