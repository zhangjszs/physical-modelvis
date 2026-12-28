import { create } from 'zustand';
import type { SimulationResult, TrajectoryPoint } from 'physics-core';
import { createPhysicsPendulumSource } from '../scientific/physicsPendulumSource';
import { createManagedPlaybackController } from '../scientific/managedPlaybackController';
import type { SimulationState, VisibleLayers, GraphType } from '../types/visualization';
import { loadAllScenes, getDefaultParams } from '../scenes/sceneRegistry';
import {
    configuredDemoDuration,
    getPlaybackDuration,
    findFrameIndex,
    collisionEventTime,
    getFrame,
    MIN_PLAYABLE_DURATION_S
} from '../utils/frameUtils';

// 出现回归时可用 VITE_PENDULUM_TIMELINE=off 构建退回旧播放路径。
export const enablePendulumTimeline = import.meta.env.VITE_PENDULUM_TIMELINE !== 'off';
export const enableCollisionTimeline = import.meta.env.VITE_COLLISION_TIMELINE !== 'off';
export const enableProjectileTimeline = import.meta.env.VITE_PROJECTILE_TIMELINE !== 'off';

type DemoRestore = Pick<SimulationState, 'simulationResult' | 'parameters' | 'selectedGraph' | 'currentTime'>;
const managedPlayback = createManagedPlaybackController<
    SimulationResult,
    TrajectoryPoint,
    DemoRestore,
    readonly [TrajectoryPoint, TrajectoryPoint]
>({
    clock: {
        nowMs: () => performance.now(),
        request: callback => requestAnimationFrame(callback),
        cancel: id => cancelAnimationFrame(id)
    },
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

    applyPreset: parameters => {
        set({ parameters: { ...parameters } });
    },

    setSimulationResult: result => {
        const old = get();
        if (old.recordedPendulum) return;
        clearManagedPlayback();
        const source =
            enablePendulumTimeline && old.currentScene === 'simple-pendulum' && old.appMode === 'scenes'
                ? createPhysicsPendulumSource(result)
                : null;
        const track = result.trajectories[0];
        const canPlayProjectile =
            enableProjectileTimeline &&
            old.appMode === 'scenes' &&
            old.currentScene === 'projectile' &&
            result.meta?.model === 'projectile' &&
            track &&
            track.length > 1 &&
            track[track.length - 1]!.t >= MIN_PLAYABLE_DURATION_S;
        const canPlayCollision =
            enableCollisionTimeline &&
            old.appMode === 'scenes' &&
            old.currentScene === 'collision' &&
            (result.meta?.model === 'collision-elastic' || result.meta?.model === 'collision-inelastic') &&
            (result.trajectories[1]?.length ?? 0) > 1 &&
            (track?.length ?? 0) > 1;
        const collisionTime = canPlayCollision ? collisionEventTime(result) : undefined;
        const times = track?.map(point => point.t) ?? [];
        if (collisionTime !== undefined && !times.includes(collisionTime)) {
            times.splice(findFrameIndex(result.trajectories, collisionTime), 0, collisionTime);
        }
        if (
            track &&
            (source || canPlayProjectile || canPlayCollision) &&
            startManagedPlayback(
                source ? 'simple-pendulum' : canPlayCollision ? 'collision' : 'projectile',
                result,
                times,
                old.playbackSpeed,
                source ?? undefined
            )
        ) {
            const timeS = playbackTimeline.view.getSnapshot()!.timeS;
            set({
                simulationResult: result,
                currentTime: timeS,
                currentFrameIndex: 0,
                isPlaying: false,
                errorMessage: null,
                experimentData: null
            });
            if (old.isPlaying) playbackTimeline.play();
            return;
        }
        set({
            simulationResult: result,
            currentTime: 0,
            currentFrameIndex: 0,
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
        if (ownsManagedPlayback(simulationResult)) {
            playbackTimeline.seek(t);
            return;
        }
        const trajectories = simulationResult.trajectories;
        const totalDuration = getPlaybackDuration(trajectories, get());
        const clamped = Math.max(0, Math.min(t, totalDuration));
        // 二分查找 O(log n) — 与 findFrameIndex 保持一致, 避免每帧 O(n) 线性扫描
        const idx = findFrameIndex(trajectories, clamped);
        set({ currentTime: clamped, currentFrameIndex: idx });
    },

    play: () => {
        if (ownsManagedPlayback(get().simulationResult)) playbackTimeline.play();
        else set({ isPlaying: true });
    },
    pause: () => {
        if (ownsManagedPlayback(get().simulationResult)) playbackTimeline.pause();
        else set({ isPlaying: false });
    },

    reset: () => {
        const { simulationResult } = get();
        if (ownsManagedPlayback(simulationResult)) {
            playbackTimeline.pause();
            const first = simulationResult?.trajectories[0]?.[0]?.t;
            if (first !== undefined) playbackTimeline.seek(first);
            return;
        }
        set({ currentTime: 0, currentFrameIndex: 0, isPlaying: false });
    },

    stepForward: () => {
        const { simulationResult, currentFrameIndex } = get();
        if (!simulationResult) return;
        if (ownsManagedPlayback(simulationResult)) {
            playbackTimeline.step(1);
            return;
        }
        const demo = configuredDemoDuration(get());
        if (demo !== undefined) {
            get().setCurrentTime(get().currentTime + demo / 100);
            return;
        }
        const points = simulationResult.trajectories[0] ?? [];
        const next = Math.min(currentFrameIndex + 1, points.length - 1);
        set({ currentFrameIndex: next, currentTime: points[next]?.t ?? 0 });
    },

    stepBackward: () => {
        const { simulationResult, currentFrameIndex } = get();
        if (!simulationResult) return;
        if (ownsManagedPlayback(simulationResult)) {
            playbackTimeline.step(-1);
            return;
        }
        const demo = configuredDemoDuration(get());
        if (demo !== undefined) {
            get().setCurrentTime(get().currentTime - demo / 100);
            return;
        }
        const points = simulationResult.trajectories[0] ?? [];
        const prev = Math.max(currentFrameIndex - 1, 0);
        set({ currentFrameIndex: prev, currentTime: points[prev]?.t ?? 0 });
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
