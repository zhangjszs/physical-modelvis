import { create } from 'zustand';
import type { SimulationResult, TrajectoryPoint } from 'physics-core';
import { createPendulumSession, PENDULUM_BOB } from '../scientific/pendulumProvider';
import type { PendulumChannels, PendulumSource } from '../scientific/pendulumProvider';
import { createPhysicsPendulumSource } from '../scientific/physicsPendulumSource';
import { createPlaybackTimeline } from '../scientific/playbackTimeline';
import { createCurrentFrameReader } from '../scientific/currentFrameReader';
import type { SimulationState, VisibleLayers, GraphType } from '../types/visualization';
import { loadAllScenes, getDefaultParams } from '../scenes/sceneRegistry';
import { getPlaybackDuration, findFrameIndex, getFrame, MIN_PLAYABLE_DURATION_S } from '../utils/frameUtils';

// 出现回归时可用 VITE_PENDULUM_TIMELINE=off 构建退回旧播放路径。
export const enablePendulumTimeline = import.meta.env.VITE_PENDULUM_TIMELINE !== 'off';
const playbackTimeline = createPlaybackTimeline({
    nowMs: () => performance.now(),
    request: callback => requestAnimationFrame(callback),
    cancel: id => cancelAnimationFrame(id)
});
export const enableProjectileTimeline = import.meta.env.VITE_PROJECTILE_TIMELINE !== 'off';
type ManagedScene = 'simple-pendulum' | 'projectile';
let managedRun: { scene: ManagedScene; result: SimulationResult } | null = null;
let latestPlaybackId = 0;
type FramePayload =
    | {
          readonly scene: 'simple-pendulum';
          readonly kind: 'frame';
          readonly runId: number;
          readonly timeS: number;
          readonly channels: PendulumChannels;
      }
    | {
          readonly scene: 'projectile';
          readonly runId: number;
          readonly timeS: number;
          readonly sample: TrajectoryPoint;
      };
const currentFrame = createCurrentFrameReader<SimulationResult, FramePayload>();
const pendulumSession = createPendulumSession();
let beforeDemo: Pick<SimulationState, 'simulationResult' | 'parameters' | 'selectedGraph' | 'currentTime'> | null =
    null;

function readManagedFrame(scene: ManagedScene, result: SimulationResult | null, timeS: number) {
    if (!result || managedRun?.scene !== scene || !ownsManagedPlayback(result)) return null;
    if (useSimulationStore.getState().currentTime !== timeS) return null;
    const cursor = playbackTimeline.view.getSnapshot();
    return cursor ? currentFrame.read(result, cursor, timeS) : null;
}

export function readPendulumFrame(result: SimulationResult | null, timeS: number) {
    const frame = readManagedFrame('simple-pendulum', result, timeS);
    return frame?.scene === 'simple-pendulum' ? frame : null;
}

export function ownsManagedPlayback(result: SimulationResult | null): boolean {
    const state = useSimulationStore.getState();
    return (
        result !== null &&
        result === managedRun?.result &&
        state.simulationResult === result &&
        state.currentScene === managedRun.scene &&
        state.appMode === 'scenes'
    );
}

export function ownsPendulumPlayback(result: SimulationResult | null): boolean {
    return managedRun?.scene === 'simple-pendulum' && ownsManagedPlayback(result);
}

export function readProjectileFrame(result: SimulationResult | null, timeS: number) {
    const frame = readManagedFrame('projectile', result, timeS);
    return frame?.scene === 'projectile' ? frame : null;
}

function clearManagedPlayback() {
    managedRun = null;
    currentFrame.clear();
    playbackTimeline.clearRun();
    pendulumSession.clear();
}

function startManagedPlayback(
    scene: ManagedScene,
    result: SimulationResult,
    samples: readonly number[],
    rate: number,
    source?: PendulumSource
) {
    let pendulumSourceId: number | undefined;
    if (source) {
        pendulumSourceId = pendulumSession.beginRun();
        if (!pendulumSession.publish(pendulumSourceId, source)) return false;
    }
    const runId = ++latestPlaybackId;
    if (!playbackTimeline.loadRun(runId, samples)) {
        pendulumSession.clear();
        return false;
    }
    playbackTimeline.setRate(rate);
    const sourceId = pendulumSourceId;
    currentFrame.bind(runId, result, timeS => {
        if (scene === 'simple-pendulum') {
            if (sourceId === undefined) return null;
            const read = pendulumSession.provider.read(sourceId, PENDULUM_BOB, timeS);
            return read.kind === 'frame' ? { ...read, scene, runId } : null;
        }
        // 引擎轨迹使用 y 向上，不套用单摆坐标转换。
        const sample = getFrame(result, timeS);
        return sample ? { scene, runId, timeS, sample } : null;
    });
    managedRun = { scene, result };
    return true;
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
        clearManagedPlayback();
        beforeDemo = null;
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
        clearManagedPlayback();
        beforeDemo = null;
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
        if (
            track &&
            (source || canPlayProjectile) &&
            startManagedPlayback(
                source ? 'simple-pendulum' : 'projectile',
                result,
                track.map(point => point.t),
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
        beforeDemo = {
            simulationResult: old.simulationResult,
            currentTime: old.currentTime,
            parameters: old.parameters,
            selectedGraph: old.selectedGraph
        };
        clearManagedPlayback();
        if (!startManagedPlayback('simple-pendulum', demo.result, demo.sampleTimesS, old.playbackSpeed, demo.source)) {
            beforeDemo = null;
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
        const restore = beforeDemo;
        beforeDemo = null;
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
        const totalDuration = getPlaybackDuration(trajectories);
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

// 只镜像当前 run，旧动画回调和其他场景不能成为新的时间写入者。
playbackTimeline.view.subscribe(() => {
    const frame = playbackTimeline.view.getSnapshot();
    const result = managedRun?.result;
    if (!frame || !result || !ownsManagedPlayback(result)) return;
    useSimulationStore.setState({
        currentTime: frame.timeS,
        currentFrameIndex: findFrameIndex(result.trajectories, frame.timeS),
        isPlaying: frame.playing,
        playbackSpeed: frame.rate
    });
});

if (typeof document !== 'undefined') {
    const playbackDocument = document;
    const pauseWhenHidden = () => {
        const { isPlaying, simulationResult } = useSimulationStore.getState();
        if (playbackDocument.visibilityState === 'hidden' && isPlaying && ownsManagedPlayback(simulationResult)) {
            // 保留最后发布的时刻，避免补算隐藏前未执行的动画帧。
            playbackTimeline.pause({ settleElapsed: false });
        }
    };
    playbackDocument.addEventListener('visibilitychange', pauseWhenHidden);
    import.meta.hot?.dispose(() => playbackDocument.removeEventListener('visibilitychange', pauseWhenHidden));
}
