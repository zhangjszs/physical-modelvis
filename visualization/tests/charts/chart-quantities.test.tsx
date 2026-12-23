import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { extractGraphSeries } from '../../src/adapters/simulationResultAdapter';
import { GraphPanel } from '../../src/components/charts/GraphPanel';
import { collisionScene } from '../../src/scenes/scenes/mechanics/collision';
import { newton_third_lawScene } from '../../src/scenes/scenes/mechanics/newton-third-law';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { perpetuum_mobileScene } from '../../src/scenes/scenes/thermodynamics/perpetuum-mobile';
import { useSimulationStore } from '../../src/store/simulationStore';
import type { SceneConfig } from '../../src/types/visualization';

function solve(scene: SceneConfig, parameters: Record<string, number> = {}) {
    const { result, error } = runSceneSimulation(scene, parameters);
    if (!result) throw new Error(error ?? '求解失败');
    return result;
}

const initial = useSimulationStore.getState();
afterEach(() => {
    cleanup();
    useSimulationStore.setState(initial);
});

it('#210 单摆缺可靠质量关联和力曲线时两项均缺测', () => {
    const result = solve(simple_pendulumScene, { mass: 2 });
    expect(extractGraphSeries(result, 'p_t')).toEqual([]);
    expect(extractGraphSeries(result, 'F_t')).toEqual([]);
});

it('#210 碰撞使用引擎的带符号系统动量', () => {
    const result = solve(collisionScene, { m1: 2, v1: -5, v2: 0 });
    const [series] = extractGraphSeries(result, 'p_t');
    expect(series?.unit).toBe('kg·m/s');
    expect(series?.data[19]?.value).toBe(-10);
});

it('#210 不把永动机的 p_t 功曲线解释为动量', () => {
    const result = solve(perpetuum_mobileScene);
    expect(result.charts.p_t?.yUnit).toBe('J');
    expect(extractGraphSeries(result, 'p_t')).toEqual([]);
});

it.each([-6, 0, 9])('#210 牛顿第三定律原样提供 %s N', forceAB => {
    const result = solve(newton_third_lawScene, { forceAB });
    const [series] = extractGraphSeries(result, 'F_t');
    expect(series?.unit).toBe('N');
    expect(series?.data).toHaveLength(result.trajectories[0]!.length);
    expect(series?.data.every(point => point.value === forceAB)).toBe(true);
});

it('#210 图表缺测保留选项卡，可以换图与切场景', () => {
    class ResizeObserverStub {
        observe() {}
        unobserve() {}
        disconnect() {}
    }
    globalThis.ResizeObserver = ResizeObserverStub;
    useSimulationStore.setState({
        currentScene: 'simple-pendulum',
        selectedGraph: 'F_t',
        simulationResult: solve(simple_pendulumScene, { mass: 2 })
    });
    render(<GraphPanel />);
    expect(screen.getByText('当前结果无可用曲线')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'a-t' }));
    expect(screen.queryByText('当前结果无可用曲线')).toBeNull();

    act(() => {
        useSimulationStore.setState({
            currentScene: 'newton-third-law',
            selectedGraph: 'F_t',
            simulationResult: solve(newton_third_lawScene, { forceAB: 0 })
        });
    });
    expect(screen.getByRole('button', { name: 'F-t' })).toBeTruthy();
    expect(screen.queryByText('当前结果无可用曲线')).toBeNull();
});
