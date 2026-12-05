import { create } from 'zustand';
import type { SimulationResult } from 'physics-core';
import { createPendulumSession, PENDULUM_BOB } from '../scientific/pendulumProvider';
import type { PendulumRead } from '../scientific/pendulumProvider';
import { createPhysicsPendulumSource } from '../scientific/physicsPendulumSource';
import { createPendulumTimeline } from '../scientific/pendulumTimeline';
import type { SimulationState, VisibleLayers, GraphType } from '../types/visualization';
import { loadAllScenes, getDefaultParams } from '../scenes/sceneRegistry';
import { getPlaybackDuration, findFrameIndex } from '../utils/frameUtils';

// 出现回归时可用 VITE_PENDULUM_TIMELINE=off 构建退回旧播放路径。
const enablePendulumTimeline = import.meta.env.VITE_PENDULUM_TIMELINE !== 'off';
const pendulumTimeline = createPendulumTimeline({
    nowMs: () => performance.now(),
    request: callback => requestAnimationFrame(callback),
    cancel: id => cancelAnimationFrame(id)
});
let pendulumResult: SimulationResult | null = null;
const pendulumSession = createPendulumSession();
type PendulumFrame = Extract<PendulumRead, { kind: 'frame' }>;
let sharedPendulumFrame: PendulumFrame | null = null;

/** 一次采样供所有视图读取；拒绝旧渲染闭包或不同时间的请求。 */
export function readPendulumFrame(result: SimulationResult | null, timeS: number): PendulumFrame | null {
    if (!ownsPendulumPlayback(result) || useSimulationStore.getState().currentTime !== timeS) return null;
    const timeline = pendulumTimeline.view.getSnapshot();
    if (!timeline || timeline.timeS !== timeS) return null;
    if (sharedPendulumFrame?.runId === timeline.runId && sharedPendulumFrame.timeS === timeS) {
        return sharedPendulumFrame;
    }
    const read = pendulumSession.provider.read(timeline.runId, PENDULUM_BOB, timeS);
    sharedPendulumFrame = read.kind === 'frame' ? read : null;
    return sharedPendulumFrame;
}

export function ownsPendulumPlayback(result: SimulationResult | null): boolean {
    const state = useSimulationStore.getState();
    return (
        result !== null &&
        result === pendulumResult &&
        state.simulationResult === result &&
        state.currentScene === 'simple-pendulum' &&
        state.appMode === 'scenes'
    );
}

function clearPendulumPlayback() {
    pendulumResult = null;
    sharedPendulumFrame = null;
    pendulumTimeline.clearRun();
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
        if (mode !== 'scenes' && ownsPendulumPlayback(get().simulationResult)) {
            pendulumTimeline.pause();
        }
        set({ appMode: mode });
    },

    setScene: sceneId => {
        clearPendulumPlayback();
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
            errorMessage: null,
            experimentData: null,
            selectedGraph: getDefaultGraphForScene(sceneId)
        }));
    },

    setSceneWithParameters: (sceneId, parameters) => {
        clearPendulumPlayback();
        set(s => ({
            currentScene: sceneId,
            parameters: { ...parameters },
            parametersSceneId: sceneId,
            sceneLoadVersion: s.sceneLoadVersion + 1,
            isPlaying: false,
            currentTime: 0,
            currentFrameIndex: 0,
            simulationResult: null,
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
        clearPendulumPlayback();
        const old = get();
        const source =
            enablePendulumTimeline && old.currentScene === 'simple-pendulum' && old.appMode === 'scenes'
                ? createPhysicsPendulumSource(result)
                : null;
        const runId = source ? pendulumSession.beginRun() : 0;
        if (
            source &&
            pendulumTimeline.loadRun(
                runId,
                result.trajectories[0]!.map(point => point.t)
            ) &&
            pendulumSession.publish(runId, source)
        ) {
            pendulumTimeline.setRate(old.playbackSpeed);
            pendulumResult = result;
            const timeS = pendulumTimeline.view.getSnapshot()!.timeS;
            set({
                simulationResult: result,
                currentTime: timeS,
                currentFrameIndex: 0,
                isPlaying: false,
                errorMessage: null,
                experimentData: null
            });
            if (old.isPlaying) pendulumTimeline.play();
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

    setExperimentData: data => {
        set({ experimentData: data });
    },

    setCurrentTime: t => {
        const { simulationResult } = get();
        if (!simulationResult) return;
        if (ownsPendulumPlayback(simulationResult)) {
            pendulumTimeline.seek(t);
            return;
        }
        const trajectories = simulationResult.trajectories;
        const totalDuration = getPlaybackDuration(trajectories);
        const clamped = Math.max(0, Math.min(t, totalDuration));
        // 二分查找 O(log n) — 与 findFrameIndex 保持一致, 避免每帧 O(n) 线性扫描
        const idx = findFrameIndex(trajectories, clamped);
        set({ currentTime: clamped, currentFrameIndex: idx });
    },

    play: () => {
        if (ownsPendulumPlayback(get().simulationResult)) pendulumTimeline.play();
        else set({ isPlaying: true });
    },
    pause: () => {
        if (ownsPendulumPlayback(get().simulationResult)) pendulumTimeline.pause();
        else set({ isPlaying: false });
    },

    reset: () => {
        const { simulationResult } = get();
        if (ownsPendulumPlayback(simulationResult)) {
            pendulumTimeline.pause();
            const first = simulationResult?.trajectories[0]?.[0]?.t;
            if (first !== undefined) pendulumTimeline.seek(first);
            return;
        }
        set({ currentTime: 0, currentFrameIndex: 0, isPlaying: false });
    },

    stepForward: () => {
        const { simulationResult, currentFrameIndex } = get();
        if (!simulationResult) return;
        if (ownsPendulumPlayback(simulationResult)) {
            pendulumTimeline.step(1);
            return;
        }
        const points = simulationResult.trajectories[0] ?? [];
        const next = Math.min(currentFrameIndex + 1, points.length - 1);
        set({ currentFrameIndex: next, currentTime: points[next]?.t ?? 0 });
    },

    stepBackward: () => {
        const { simulationResult, currentFrameIndex } = get();
        if (!simulationResult) return;
        if (ownsPendulumPlayback(simulationResult)) {
            pendulumTimeline.step(-1);
            return;
        }
        const points = simulationResult.trajectories[0] ?? [];
        const prev = Math.max(currentFrameIndex - 1, 0);
        set({ currentFrameIndex: prev, currentTime: points[prev]?.t ?? 0 });
    },

    setPlaybackSpeed: speed => {
        if (ownsPendulumPlayback(get().simulationResult)) pendulumTimeline.setRate(speed);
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

// 只镜像当前单摆 run，旧动画回调和其他场景不能成为新的时间写入者。
pendulumTimeline.view.subscribe(() => {
    const frame = pendulumTimeline.view.getSnapshot();
    if (!frame || !pendulumResult || !ownsPendulumPlayback(pendulumResult)) return;
    useSimulationStore.setState({
        currentTime: frame.timeS,
        currentFrameIndex: findFrameIndex(pendulumResult.trajectories, frame.timeS),
        isPlaying: frame.playing,
        playbackSpeed: frame.rate
    });
});
