import { useCallback, useEffect, useRef } from 'react';
import { useSimulationStore } from '../../store/simulationStore';
import { runSceneSimulation } from '../../adapters/physicsCoreAdapter';
import { getDefaultParams } from '../../scenes/sceneRegistry';
import { computePhotogateMeasurements } from '../../utils/photogate';

const LIVE_UPDATE_DELAY_MS = 150;

/**
 * 仿真运行副作用 hook：场景初始化、自动运行、air-track 光电门数据。
 * 从 ProjectileScene 拆出，行为原样迁移。
 */
export function useSceneSimulation(): { runSimulation: () => void; scheduleSimulation: () => void } {
    const currentScene = useSimulationStore(s => s.currentScene);
    const parameters = useSimulationStore(s => s.parameters);
    const sceneLoadVersion = useSimulationStore(s => s.sceneLoadVersion);
    const simulationResult = useSimulationStore(s => s.simulationResult);
    const scenes = useSimulationStore(s => s.scenes);
    // action / stable selectors 返回 stable 引用, 不会触发重渲染
    const setSimulationResult = useSimulationStore(s => s.setSimulationResult);
    const setErrorMessage = useSimulationStore(s => s.setErrorMessage);
    const ensureSceneParameters = useSimulationStore(s => s.ensureSceneParameters);
    const setExperimentData = useSimulationStore(s => s.setExperimentData);

    const scene = scenes.find(s => s.id === currentScene);
    const recorded = useSimulationStore(s => s.recordedPendulum !== null);
    const pendingSimulation = useRef<ReturnType<typeof setTimeout> | null>(null);

    const cancelScheduledSimulation = useCallback(() => {
        if (pendingSimulation.current !== null) clearTimeout(pendingSimulation.current);
        pendingSimulation.current = null;
    }, []);

    useEffect(() => cancelScheduledSimulation, [cancelScheduledSimulation, recorded]);

    // 初始化默认参数
    useEffect(() => {
        if (!scene) return;
        const defaults = getDefaultParams(currentScene);
        ensureSceneParameters(currentScene, defaults);
    }, [currentScene, ensureSceneParameters, scene]);

    // 即时运行使用最新参数，并取代尚未执行的实时更新。
    const runSimulation = useCallback(() => {
        cancelScheduledSimulation();
        const {
            recordedPendulum,
            currentScene: activeSceneId,
            parameters: liveParams,
            scenes
        } = useSimulationStore.getState();
        if (recordedPendulum) return;
        const activeScene = scenes.find(s => s.id === activeSceneId);
        if (!activeScene) return;
        const currentParams = Object.keys(liveParams).length > 0 ? liveParams : getDefaultParams(activeSceneId);
        const { result, error } = runSceneSimulation(activeScene, currentParams);
        if (error) {
            setErrorMessage(error);
            return;
        }
        if (result) {
            setSimulationResult(result);
        }
    }, [cancelScheduledSimulation, setSimulationResult, setErrorMessage]);

    // 防抖随工作台存活。收起检查器或切换标签仍保留同一场景的更新。
    const scheduleSimulation = useCallback(() => {
        cancelScheduledSimulation();
        const { currentScene, sceneLoadVersion } = useSimulationStore.getState();
        pendingSimulation.current = setTimeout(() => {
            pendingSimulation.current = null;
            const current = useSimulationStore.getState();
            if (current.currentScene === currentScene && current.sceneLoadVersion === sceneLoadVersion) {
                runSimulation();
            }
        }, LIVE_UPDATE_DELAY_MS);
    }, [cancelScheduledSimulation, runSimulation]);

    // 3D 器材直接操作（拖拽/点选）→ 参数已由舞台写入，这里统一防抖重解。
    // 与参数面板共用同一条 runSimulation 链路，不存在"只改 mesh"的第二套状态。
    const stageEditEpoch = useSimulationStore(s => s.stageEditEpoch);
    useEffect(() => {
        if (stageEditEpoch <= 0) return;
        scheduleSimulation();
    }, [stageEditEpoch, scheduleSimulation]);

    // 首次加载自动运行
    //
    // #111 根因：首屏生产构建空白 — scenes 经领域 chunk 异步加载，首跑时 store.scenes
    // 仍为空导致 runSimulation 静默返回（activeScene 未定义），且本 effect 原先不依赖
    // scenes，到货后永不重试。把 scenes 纳入依赖：到货即补跑一次；scenes 只 set 一次，
    // 身份稳定后不再重复触发。
    useEffect(() => {
        runSimulation();
    }, [currentScene, sceneLoadVersion, scenes, runSimulation]);

    // 计算气垫导轨实验的光电门测量数据
    useEffect(() => {
        if (currentScene !== 'air-track' || !simulationResult) {
            setExperimentData(null);
            return;
        }
        const trajectory = simulationResult.trajectories[0];
        if (!trajectory || trajectory.length === 0) {
            setExperimentData(null);
            return;
        }
        const x1 = parameters['x1'] ?? 0.3;
        const x2 = parameters['x2'] ?? 0.8;
        const flagWidth = parameters['flagWidth'] ?? 0.02;
        const measurements = computePhotogateMeasurements(trajectory, {
            gatePositions: [x1, x2],
            flagWidth
        });
        setExperimentData(measurements);
    }, [simulationResult, parameters, currentScene, setExperimentData]);

    return { runSimulation, scheduleSimulation };
}
