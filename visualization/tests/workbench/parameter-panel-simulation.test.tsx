import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { solveProblem } from 'physics-core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { WorkbenchScene } from '../../src/components/workbench/WorkbenchScene';
import { em_combinedScene } from '../../src/scenes/scenes/electromagnetism/em-combined';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { interferenceScene } from '../../src/scenes/scenes/optics/interference';
import { getClassroomScript } from '../../src/scenes/classroomScripts';
import { useSimulationStore } from '../../src/store/simulationStore';

vi.mock('../../src/adapters/physicsCoreAdapter', () => ({ runSceneSimulation: vi.fn() }));
vi.mock('../../src/components/workbench/SceneStage', () => ({ SceneStage: () => null }));

const liveScene = { ...em_combinedScene, id: 'live-simulation-fixture', name: '实时参数实验' };
const manualScene = { ...liveScene, id: 'manual-simulation-fixture', name: '手动参数实验', liveUpdate: false };
const mockRun = vi.mocked(runSceneSimulation);
const initial = useSimulationStore.getState();

beforeEach(() => {
    vi.useFakeTimers();
    mockRun.mockReset().mockReturnValue({ result: solveProblem(em_combinedScene.buildProblem({})), error: null });
    useSimulationStore.setState({
        currentScene: liveScene.id,
        parametersSceneId: liveScene.id,
        parameters: { duration: 0.1 },
        scenes: [liveScene, manualScene]
    });
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useSimulationStore.setState(initial);
});

function changeDuration(value: number) {
    fireEvent.change(screen.getByRole('spinbutton', { name: '模拟时长 数值输入' }), {
        target: { value: String(value) }
    });
}

function advance(ms: number) {
    act(() => vi.advanceTimersByTime(ms));
}

it('#224 收起面板后仍会用提交到 store 的参数求解', () => {
    render(<WorkbenchScene />);
    mockRun.mockClear();
    changeDuration(0.01);
    fireEvent.click(screen.getByRole('button', { name: '收起实验面板' }));
    expect(screen.queryByRole('spinbutton', { name: '模拟时长 数值输入' })).toBeNull();
    expect(mockRun).not.toHaveBeenCalled();

    advance(150);
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(liveScene, { duration: 0.01 });
});

it('#224 连续改参从最后一次输入计时，只求解一次', () => {
    render(<WorkbenchScene />);
    mockRun.mockClear();
    changeDuration(0.04);
    advance(100);
    changeDuration(0.02);
    advance(50);
    expect(mockRun).not.toHaveBeenCalled();

    advance(100);
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(liveScene, { duration: 0.02 });
});

it('#224 切场景后丢弃旧任务，手动模式只在按下运行时求解', () => {
    render(<WorkbenchScene />);
    mockRun.mockClear();
    changeDuration(0.01);
    act(() => useSimulationStore.getState().setSceneWithParameters(manualScene.id, { duration: 0.1 }));
    changeDuration(0.02);
    advance(150);
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(manualScene, { duration: 0.1 });

    fireEvent.click(screen.getByRole('button', { name: '运行仿真' }));
    expect(mockRun).toHaveBeenCalledTimes(2);
    expect(mockRun).toHaveBeenLastCalledWith(manualScene, { duration: 0.02 });
});

it('#224 工作台整体卸载会取消待运行任务', () => {
    const view = render(<WorkbenchScene />);
    mockRun.mockClear();
    changeDuration(0.01);
    view.unmount();
    advance(150);
    expect(mockRun).not.toHaveBeenCalled();
});

function selectPresetScene(liveUpdate: boolean) {
    const scene = { ...interferenceScene, liveUpdate };
    useSimulationStore.setState({
        currentScene: scene.id,
        parametersSceneId: scene.id,
        parameters: { wavelength: 600 },
        scenes: [scene]
    });
    render(<WorkbenchScene />);
    mockRun.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /参数调试/ }));
    return scene;
}

it('#224 连续点击真实预设后收起面板，最后一组参数在 150 ms 发布', () => {
    const scene = selectPresetScene(true);
    fireEvent.click(screen.getByRole('button', { name: '红光' }));
    advance(41);
    fireEvent.click(screen.getByRole('button', { name: '蓝光' }));
    fireEvent.click(screen.getByRole('button', { name: '收起实验面板' }));
    advance(149);
    expect(mockRun).not.toHaveBeenCalled();

    advance(1);
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(scene, scene.presets?.find(p => p.id === 'blue-light')?.parameters);
});

it('#224 手动模式应用预设后等待运行按钮', () => {
    const scene = selectPresetScene(false);
    fireEvent.click(screen.getByRole('button', { name: '红光' }));
    advance(150);
    expect(mockRun).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '运行仿真' }));
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(scene, scene.presets?.find(p => p.id === 'red-light')?.parameters);
});

it('#224 切教案保留待运行改参，主动载入教案例程仍立即求解并播放', () => {
    const scene = simple_pendulumScene;
    useSimulationStore.setState({
        currentScene: scene.id,
        parametersSceneId: scene.id,
        parameters: { length: 1 },
        scenes: [scene]
    });
    render(<WorkbenchScene />);
    mockRun.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /参数调试/ }));
    const changeLength = (length: number) => {
        fireEvent.change(screen.getByRole('spinbutton', { name: /摆长.*数值输入/ }), {
            target: { value: String(length) }
        });
    };
    changeLength(2);
    fireEvent.click(screen.getByRole('button', { name: /课堂教案/ }));
    advance(149);
    expect(mockRun).not.toHaveBeenCalled();
    advance(1);
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(scene, { length: 2 });

    fireEvent.click(screen.getByRole('button', { name: /参数调试/ }));
    changeLength(1.5);
    fireEvent.click(screen.getByRole('button', { name: /课堂教案/ }));
    fireEvent.click(screen.getByRole('button', { name: /下一步：进入启发演示/ }));
    mockRun.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /一键载入黄金参数并播放/ }));
    expect(mockRun).toHaveBeenCalledExactlyOnceWith(scene, getClassroomScript(scene.id)?.demoParams);
    expect(useSimulationStore.getState().isPlaying).toBe(true);
    advance(150);
    expect(mockRun).toHaveBeenCalledTimes(1);
});
