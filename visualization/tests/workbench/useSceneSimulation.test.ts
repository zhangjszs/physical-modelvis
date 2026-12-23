/**
 * useSceneSimulation 行为测试 — 仿真运行器 + air-track 光电门
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import { useSceneSimulation } from '../../src/components/workbench/useSceneSimulation';
import { useSimulationStore } from '../../src/store/simulationStore';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import type { SimulationResult } from 'physics-core';

vi.mock('../../src/adapters/physicsCoreAdapter', () => ({
    runSceneSimulation: vi.fn()
}));

const mockRun = vi.mocked(runSceneSimulation);

const okResult = {
    trajectories: [
        [
            { position: { x: 0, y: 0 }, velocity: { x: 1, y: 0 }, t: 0 },
            { position: { x: 1, y: 1 }, velocity: { x: 1, y: 1 }, t: 1 }
        ]
    ],
    charts: {},
    diagnostics: { maxValues: {} }
} as unknown as SimulationResult;

function scene(id: string, params: Array<Record<string, number>> = []) {
    return {
        id,
        name: id,
        model: 'projectile',
        parameters: params,
        buildProblem: (p: Record<string, number>) => ({ model: 'projectile', parameters: p })
    } as unknown as Parameters<typeof runSceneSimulation>[0];
}

describe('useSceneSimulation', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        useSimulationStore.setState({
            currentScene: 'projectile',
            parameters: { angle: 45 },
            parametersSceneId: 'projectile',
            sceneLoadVersion: 0,
            scenes: [scene('projectile')],
            simulationResult: null,
            experimentData: null
        });
    });

    it('挂载时自动运行一次仿真', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        renderHook(() => useSceneSimulation());
        expect(mockRun).toHaveBeenCalledTimes(1);
        expect(useSimulationStore.getState().simulationResult).toBe(okResult);
    });

    it('sceneLoadVersion 变化 → 重新运行', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        renderHook(() => useSceneSimulation());
        expect(mockRun).toHaveBeenCalledTimes(1);
        act(() => useSimulationStore.setState({ sceneLoadVersion: 1 }));
        expect(mockRun).toHaveBeenCalledTimes(2);
    });

    it('求解失败 → 写入 errorMessage, 不写入 simulationResult', () => {
        mockRun.mockReturnValue({ result: null, error: '参数错误: angle 超出范围' });
        renderHook(() => useSceneSimulation());
        expect(useSimulationStore.getState().errorMessage).toContain('参数错误');
        expect(useSimulationStore.getState().simulationResult).toBeNull();
    });

    it('runSimulation 手动调用 → 重新求解', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        const { result } = renderHook(() => useSceneSimulation());
        mockRun.mockClear();
        act(() => result.current.runSimulation());
        expect(mockRun).toHaveBeenCalledTimes(1);
    });

    it('#224 立即运行清除待执行的实时仿真', () => {
        vi.useFakeTimers();
        try {
            mockRun.mockReturnValue({ result: okResult, error: null });
            const { result } = renderHook(() => useSceneSimulation());
            mockRun.mockClear();
            act(() => {
                const { scheduleSimulation, runSimulation } = result.current;
                scheduleSimulation();
                runSimulation();
                vi.advanceTimersByTime(150);
            });
            expect(mockRun).toHaveBeenCalledExactlyOnceWith(expect.anything(), { angle: 45 });
        } finally {
            vi.useRealTimers();
        }
    });

    it('回归: 旧闭包调用 runSimulation 时仍取最新参数', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        const { result } = renderHook(() => useSceneSimulation());
        const staleRun = result.current.runSimulation;
        act(() => useSimulationStore.getState().setParameter('angle', 60));
        mockRun.mockClear();
        act(() => staleRun());
        expect(mockRun.mock.calls[0]![1]).toMatchObject({ angle: 60 });
    });

    it('回归: 连续两次修改参数, 第二次重算必须反映第二次的值', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        const { result } = renderHook(() => useSceneSimulation());

        act(() => {
            useSimulationStore.getState().setParameter('angle', 30);
        });
        act(() => {
            useSimulationStore.getState().setParameter('angle', 75);
        });
        mockRun.mockClear();
        act(() => result.current.runSimulation());

        expect(mockRun.mock.calls[0]![1]).toMatchObject({ angle: 75 });
    });

    it('air-track 场景 + 有结果 → 写入光电门数据', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        useSimulationStore.setState({
            currentScene: 'air-track',
            scenes: [scene('air-track')],
            parameters: { x1: 0.3, x2: 0.8, flagWidth: 0.02 }
        });
        renderHook(() => useSceneSimulation());
        const data = useSimulationStore.getState().experimentData;
        expect(data).not.toBeNull();
    });

    it('非 air-track 场景 → experimentData 清空', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        useSimulationStore.setState({
            experimentData: [
                {
                    gateIndex: 0,
                    gatePosition: 0.3,
                    blockStartTime: 0.1,
                    blockEndTime: 0.2,
                    deltaT: 0.1,
                    velocity: 0.5,
                    speed: 0.5,
                    valid: true
                }
            ]
        });
        renderHook(() => useSceneSimulation());
        expect(useSimulationStore.getState().experimentData).toBeNull();
    });

    // 回归 #111 症状 A（生产构建首屏 3D 空白）: scenes 经领域 chunk 异步到货，
    // 首跑时 store.scenes 仍为空 → runSimulation 静默返回且永不重试，
    // EquipmentStage 的 rAF 循环空转、暂停态永不补帧。修复 = 自动运行 effect 依赖
    // scenes，到货即补跑一次。
    it('回归 #111: scenes 异步到货后自动补跑一次仿真', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        useSimulationStore.setState({ scenes: [], simulationResult: null });
        renderHook(() => useSceneSimulation());
        // 首跑时 scenes 为空：无 activeScene，不调用求解器、不写结果
        expect(mockRun).not.toHaveBeenCalled();
        expect(useSimulationStore.getState().simulationResult).toBeNull();
        // scenes 到货 → 补跑一次，结果落盘
        act(() => {
            useSimulationStore.setState({ scenes: [scene('projectile')] });
        });
        expect(mockRun).toHaveBeenCalledTimes(1);
        expect(useSimulationStore.getState().simulationResult).toBe(okResult);
    });

    it('回归 #111: scenes 到货补跑后不再重复触发', () => {
        mockRun.mockReturnValue({ result: okResult, error: null });
        useSimulationStore.setState({ scenes: [], simulationResult: null });
        renderHook(() => useSceneSimulation());
        act(() => {
            useSimulationStore.setState({ scenes: [scene('projectile')] });
        });
        expect(mockRun).toHaveBeenCalledTimes(1);
        // 无关 store 写入（如 currentTime）不引起重跑
        act(() => {
            useSimulationStore.setState({ currentTime: 0.5 });
        });
        expect(mockRun).toHaveBeenCalledTimes(1);
    });
});
