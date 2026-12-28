import { create } from 'zustand';
import type { SimulationResult, TrajectoryPoint } from 'physics-core';
import { createPhysicsPendulumSource } from '../scientific/physicsPendulumSource';
import { createManagedPlaybackController } from '../scientific/managedPlaybackController';
import {
    attachPlaybackPlan,
    getPlaybackPlan,
    planStepSeconds,
    recordedPlaybackPlan,
    resolvePlaybackPlan
} from '../scientific/playbackPlan';
import type { PlaybackPlan } from '../scientific/playbackPlan';
import { frameSceneId, isManagedMode, resolveScenePlaybackMode } from '../scientific/playbackRegistry';
import { createDeltaClampedClock } from '../scientific/playbackTimeline';
import type { SimulationState, VisibleLayers, GraphType } from '../types/visualization';
import { loadAllScenes, getDefaultParams } from '../scenes/sceneRegistry';
import { getPlaybackDuration, findFrameIndex, getFrame } from '../utils/frameUtils';

/**
 * 在播放计划的采样时刻上取相邻一步。
 *
 * 旧实现用 `trajectories[0][currentFrameIndex ± 1]`: 静态/近零时长场景的轨迹只有
 * 一个占位点 (或为空), `next` 永远等于 0, 于是「前进一步」时间轴 0 → 0 不动
 * (WP01 审计 50 个单步异常场景的共同根因)。计划里已有权威的采样时刻, 单步应直接读它:
 * 动态场景 = 一个轨迹采样间隔, 教学演示轴 = duration/120 的演示步长。
 */
function planStepTime(plan: PlaybackPlan | null | undefined, currentTime: number, direction: 1 | -1): number | null {
    if (!plan || !plan.capabilities.supportsStep) return null;
    const times = plan.sampleTimesS;
    if (times.length < 2) return null;
    const epsilon = Math.max(1e-9, planStepSeconds(plan) * 1e-6);
    if (direction > 0) {
        const next = times.find(t => t > currentTime + epsilon);
        return next ?? times[times.length - 1]!;
    }
    for (let i = times.length - 1; i >= 0; i--) {
        if (times[i]! < currentTime - epsilon) return times[i]!;
    }
    return times[0]!;
}

// 出现回归时可用 VITE_PENDULUM_TIMELINE=off 构建退回旧播放路径。
export const enablePendulumTimeline = import.meta.env.VITE_PENDULUM_TIMELINE !== 'off';
export const enableCollisionTimeline = import.meta.env.VITE_COLLISION_TIMELINE !== 'off';
export const enableProjectileTimeline = import.meta.env.VITE_PROJECTILE_TIMELINE !== 'off';

/** 三个回退开关的当前取值, 供播放策略注册表判定。 */
function playbackFlags() {
    return {
        pendulum: enablePendulumTimeline,
        collision: enableCollisionTimeline,
        projectile: enableProjectileTimeline
    };
}

type DemoRestore = Pick<SimulationState, 'simulationResult' | 'parameters' | 'selectedGraph' | 'currentTime'>;
const managedPlayback = createManagedPlaybackController<
    SimulationResult,
    TrajectoryPoint,
    DemoRestore,
    readonly [TrajectoryPoint, TrajectoryPoint]
>({
    // 单帧最多推进 50 ms: 长任务/切场后的时间差按时间膨胀处理, 不跳内容也不与画布错位。
    clock: createDeltaClampedClock({
        nowMs: () => performance.now(),
        request: callback => requestAnimationFrame(callback),
        cancel: id => cancelAnimationFrame(id)
    }),
    getState: () => useSimulationStore.getState(),
    sampleProjectile: (result, timeS) => getFrame(result, timeS),
    sampleCollision: (result, timeS) => {
        const first = getFrame(result, timeS, 0);
        const second = getFrame(result, timeS, 1);
        return first && second ? [first, second] : null;
    },
    onFrame: (result, frame) =>
        useSimulationStore.setState({
            currentTime: frame.timeS,
            currentFrameIndex: findFrameIndex(result.trajectories, frame.timeS),
            isPlaying: frame.playing,
            playbackSpeed: frame.rate
        })
});
const { timeline: playbackTimeline, clear: clearManagedPlayback, start: startManagedPlayback } = managedPlayback;

export function readPendulumFrame(result: SimulationResult | null, timeS: number) {
    const frame = managedPlayback.read('simple-pendulum', result, timeS);
    return frame?.scene === 'simple-pendulum' ? frame : null;
}

export function ownsManagedPlayback(result: SimulationResult | null): boolean {
    return managedPlayback.owns(result);
}

export function ownsPendulumPlayback(result: SimulationResult | null): boolean {
    return managedPlayback.ownsPendulum(result);
}

export function readProjectileFrame(result: SimulationResult | null, timeS: number) {
    const frame = managedPlayback.read('projectile', result, timeS);
    return frame?.scene === 'projectile' ? frame : null;
}

export function readCollisionFrame(result: SimulationResult | null, timeS: number) {
    const frame = managedPlayback.read('collision', result, timeS);
    return frame?.scene === 'collision' ? frame.samples : null;
}

const DEFAULT_LAYERS: VisibleLayers = {
    axes: true,
    grid: true,
    trajectory: true,
    velocityVector: true,
    accelerationVector: false,
    forceVector: false,
    energyLabels: false,
    bodyLabels: true
};

/** 根据场景 ID 返回默认选中的图表类型 */
function getDefaultGraphForScene(sceneId: string): GraphType {
    switch (sceneId) {
        case 'air-track':
            return 'x_t';
        case 'hooke-law':
            return 'x_t';
        case 'sliding-friction':
            return 'f_N';
        case 'force-composition':
            return 'F_theta';
        case 'newton-third-law':
            return 'F_t';
        default:
            return 'y_t';
    }
}

export const useSimulationStore = create<SimulationState>((set, get) => ({
    appMode: 'scenes',
    currentScene: 'projectile',
    parameters: {},
    parametersSceneId: null,
    sceneLoadVersion: 0,
    scenes: [],
    simulationResult: null,
    playbackPlan: null,
    recordedPendulum: null,
    currentTime: 0,
    currentFrameIndex: 0,
    isPlaying: false,
    playbackSpeed: 1,
    visibleLayers: { ...DEFAULT_LAYERS },
    selectedGraph: 'y_t',
    errorMessage: null,
    theme: 'dark',
    experimentData: null,
    stageEditEpoch: 0,

    // 参数对比实验
    compareMode: false,
    compareConfig: null,
    compareResults: [],

    setAppMode: mode => {
        if (mode !== 'scenes' && get().recordedPendulum) get().leaveRecordedPendulum();
        if (mode !== 'scenes' && ownsManagedPlayback(get().simulationResult)) {
            playbackTimeline.pause();
        }
        set({ appMode: mode });
    },

    setScene: sceneId => {
        managedPlayback.resetScene();
        const defaults = getDefaultParams(sceneId);
        set(s => ({
            currentScene: sceneId,
            parameters: defaults,
            parametersSceneId: sceneId,
            sceneLoadVersion: s.sceneLoadVersion + 1,
            isPlaying: false,
            currentTime: 0,
            currentFrameIndex: 0,
            simulationResult: null,
            playbackPlan: null,
            recordedPendulum: null,
            errorMessage: null,
            experimentData: null,
            selectedGraph: getDefaultGraphForScene(sceneId)
        }));
    },

    setSceneWithParameters: (sceneId, parameters) => {
        managedPlayback.resetScene();
        set(s => ({
            currentScene: sceneId,
            parameters: { ...parameters },
            parametersSceneId: sceneId,
            sceneLoadVersion: s.sceneLoadVersion + 1,
            isPlaying: false,
            currentTime: 0,
            currentFrameIndex: 0,
            simulationResult: null,
            playbackPlan: null,
            recordedPendulum: null,
            errorMessage: null,
            experimentData: null,
            selectedGraph: getDefaultGraphForScene(sceneId)
        }));
    },

    // 预载全部场景配置(领域懒加载 chunk),幂等
    ensureScenesLoaded: () => {
        if (get().scenes.length > 0) return;
        loadAllScenes().then(scenes => {
            set({ scenes });
        });
    },

    ensureSceneParameters: (sceneId, defaults) => {
        set(s => {
            if (s.currentScene !== sceneId || s.parametersSceneId === sceneId) return s;
            return {
                ...s,
                parameters: { ...defaults },
                parametersSceneId: sceneId
            };
        });
    },

    setParameter: (name, value) => {
        set(s => ({ parameters: { ...s.parameters, [name]: value } }));
    },

    /**
     * 3D 器材直接操作写入口。
     *
     * 拖拽只写参数（并递增代号），不碰仿真结果；重解由 `useSceneSimulation`
     * 观察 `stageEditEpoch` 统一防抖触发 —— 保证「拖器材 = 改参数 = 重解物理」，
     * 与参数面板、预设走**同一条**求解链路。
     */
    applyStageEdit: patch => {
        if (Object.keys(patch).length === 0) return;
        set(s => ({
            parameters: { ...s.parameters, ...patch },
            stageEditEpoch: s.stageEditEpoch + 1
        }));
    },

    applyPreset: parameters => {
        set({ parameters: { ...parameters } });
    },

    setSimulationResult: result => {
        const old = get();
        if (old.recordedPendulum) return;
        clearManagedPlayback();
        // 播放计划在此解析一次并写入结果元数据, 之后控件/画布/3D/图表读同一份时长。
        const plan = attachPlaybackPlan(
            result,
            resolvePlaybackPlan(result, { currentScene: old.currentScene, parameters: old.parameters })
        );
        const mode = resolveScenePlaybackMode(old.currentScene, result.meta?.model, plan, playbackFlags());
        const inScenes = old.appMode === 'scenes';
        const track = result.trajectories[0];
        const hasTrack = !!track && track.length > 1;
        // 专用场景要求各自的采样前提, 不满足时回退旧路径(与回退开关关闭时同一行为)。
        const canStart =
            mode === 'pendulum'
                ? hasTrack
                : mode === 'collision'
                  ? hasTrack && (result.trajectories[1]?.length ?? 0) > 1
                  : mode === 'projectile'
                    ? hasTrack
                    : isManagedMode(mode);
        const source = mode === 'pendulum' && inScenes && canStart ? createPhysicsPendulumSource(result) : null;
        if (inScenes && canStart && (mode !== 'pendulum' || source !== null)) {
            const started = startManagedPlayback(
                frameSceneId(old.currentScene, mode),
                result,
                plan.sampleTimesS,
                old.playbackSpeed,
                source ?? undefined,
                old.currentScene
            );
            if (started) {
                const timeS = playbackTimeline.view.getSnapshot()!.timeS;
                set({
                    simulationResult: result,
                    playbackPlan: plan,
                    currentTime: timeS,
                    currentFrameIndex: 0,
                    isPlaying: false,
                    errorMessage: null,
                    experimentData: null
                });
                if (old.isPlaying) playbackTimeline.play();
                return;
            }
        }
        set({
            simulationResult: result,
            playbackPlan: plan,
            currentTime: 0,
            currentFrameIndex: 0,
            isPlaying: false,
            errorMessage: null,
            experimentData: null
        });
    },

    enterRecordedPendulum: demo => {
        const old = get();
        if (
            !enablePendulumTimeline ||
            old.currentScene !== 'simple-pendulum' ||
            old.appMode !== 'scenes' ||
            old.recordedPendulum
        )
            return false;
        // 本入口只接受已通过 CSV 校验的固定演示数据。
        if (!old.simulationResult) return false;
        managedPlayback.rememberDemoRestore({
            simulationResult: old.simulationResult,
            currentTime: old.currentTime,
            parameters: old.parameters,
            selectedGraph: old.selectedGraph
        });
        clearManagedPlayback();
        if (!startManagedPlayback('simple-pendulum', demo.result, demo.sampleTimesS, old.playbackSpeed, demo.source)) {
            managedPlayback.takeDemoRestore();
            old.setSimulationResult(old.simulationResult);
            return false;
        }
        set({
            recordedPendulum: demo,
            simulationResult: demo.result,
            playbackPlan: attachPlaybackPlan(
                demo.result,
                recordedPlaybackPlan(demo.sampleTimesS.at(-1) ?? demo.source.windowS[1])
            ),
            parameters: { length: 1, mass: 1, g: 9.80665 },
            currentTime: demo.source.windowS[0],
            currentFrameIndex: 0,
            isPlaying: false,
            errorMessage: null
        });
        return true;
    },

    leaveRecordedPendulum: () => {
        const restore = managedPlayback.takeDemoRestore();
        if (!restore) return;
        clearManagedPlayback();
        set({
            recordedPendulum: null,
            parameters: restore.parameters,
            selectedGraph: restore.selectedGraph,
            isPlaying: false
        });
        if (restore.simulationResult) {
            get().setSimulationResult(restore.simulationResult);
            get().setCurrentTime(restore.currentTime);
        }
    },

    setExperimentData: data => {
        set({ experimentData: data });
    },

    setCurrentTime: t => {
        const { simulationResult } = get();
        if (!simulationResult) return;
        const playbackPlan = getPlaybackPlan(simulationResult);
        if (ownsManagedPlayback(simulationResult)) {
            playbackTimeline.seek(t);
            return;
        }
        // 静态示意场景没有时间过程, 拖动不应产生"假播放"。
        if (playbackPlan && !playbackPlan.playable) {
            set({ currentTime: 0, currentFrameIndex: 0, isPlaying: false });
            return;
        }
        const trajectories = simulationResult.trajectories;
        const totalDuration = playbackPlan?.durationS ?? getPlaybackDuration(trajectories, get());
        const clamped = Math.max(0, Math.min(t, totalDuration));
        // 二分查找 O(log n) — 与 findFrameIndex 保持一致, 避免每帧 O(n) 线性扫描
        const idx = findFrameIndex(trajectories, clamped);
        set({ currentTime: clamped, currentFrameIndex: idx });
    },

    play: () => {
        const { simulationResult } = get();
        const playbackPlan = getPlaybackPlan(simulationResult);
        if (ownsManagedPlayback(simulationResult)) playbackTimeline.play();
        else if (playbackPlan && !playbackPlan.playable) return;
        else set({ isPlaying: true });
    },
    pause: () => {
        if (ownsManagedPlayback(get().simulationResult)) playbackTimeline.pause();
        else set({ isPlaying: false });
    },

    reset: () => {
        const { simulationResult } = get();
        const playbackPlan = getPlaybackPlan(simulationResult);
        if (ownsManagedPlayback(simulationResult)) {
            playbackTimeline.pause();
            const first = playbackPlan?.sampleTimesS[0] ?? simulationResult?.trajectories[0]?.[0]?.t;
            if (first !== undefined) playbackTimeline.seek(first);
            return;
        }
        set({ currentTime: 0, currentFrameIndex: 0, isPlaying: false });
    },

    stepForward: () => {
        const { simulationResult, currentTime } = get();
        if (!simulationResult) return;
        const plan = getPlaybackPlan(simulationResult);
        const target = planStepTime(plan, currentTime, 1);
        if (target === null) return;
        // 播放中单步先暂停, 保证「暂停后状态稳定」: 否则时钟会在下一步继续跑。
        if (get().isPlaying) get().pause();
        get().setCurrentTime(target);
    },

    stepBackward: () => {
        const { simulationResult, currentTime } = get();
        if (!simulationResult) return;
        const plan = getPlaybackPlan(simulationResult);
        const target = planStepTime(plan, currentTime, -1);
        if (target === null) return;
        if (get().isPlaying) get().pause();
        get().setCurrentTime(target);
    },

    setPlaybackSpeed: speed => {
        if (ownsManagedPlayback(get().simulationResult)) playbackTimeline.setRate(speed);
        else set({ playbackSpeed: speed });
    },

    toggleLayer: layer => {
        set(s => ({
            visibleLayers: { ...s.visibleLayers, [layer]: !s.visibleLayers[layer] }
        }));
    },

    setSelectedGraph: graph => set({ selectedGraph: graph }),

    setErrorMessage: msg => set({ errorMessage: msg }),

    toggleTheme: () => set(s => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),

    // 参数对比实验
    toggleCompareMode: () => {
        set(s => {
            const next = !s.compareMode;
            // 关闭对比模式时清空结果
            return {
                compareMode: next,
                compareResults: next ? s.compareResults : []
            };
        });
    },

    setCompareConfig: config => set({ compareConfig: config }),

    setCompareResults: entries => set({ compareResults: entries })
}));

const unbindVisibility = managedPlayback.bindVisibility(typeof document === 'undefined' ? undefined : document);
import.meta.hot?.dispose(unbindVisibility);

// dev-only 验收探针（与 `__physvisRenderer` 同型模式）：3D 直接操作/可靠性巡检脚本
// 需要判断「拖器材到底有没有改参数、有没有重解物理」，只能读这份真源。生产构建被裁剪。
if (import.meta.env.DEV && typeof window !== 'undefined') {
    (window as unknown as Record<string, unknown>)['__physvisStore'] = useSimulationStore;
}
