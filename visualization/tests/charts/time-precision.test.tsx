import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { GraphPanel } from '../../src/components/charts/GraphPanel';
import { em_combinedScene } from '../../src/scenes/scenes/electromagnetism/em-combined';
import { force_compositionScene } from '../../src/scenes/scenes/mechanics/force-composition';
import { sliding_frictionScene } from '../../src/scenes/scenes/mechanics/sliding-friction';
import { useSimulationStore } from '../../src/store/simulationStore';
import type { SceneConfig } from '../../src/types/visualization';

const chart = vi.hoisted(() => ({
    line: vi.fn<(props: { data: Array<Record<string, number | null>> }) => void>(),
    axis: vi.fn<(props: { type?: string; label: { value: string } }) => void>(),
    cursor: vi.fn<(props: { x: number }) => void>(),
    tooltip: vi.fn<(props: { labelFormatter: (label: number) => string }) => void>()
}));

vi.mock('recharts', () => ({
    ResponsiveContainer: ({ children }: { children: ReactNode }) => children,
    LineChart: ({ children, data }: { children: ReactNode; data: Array<Record<string, number | null>> }) => {
        chart.line({ data });
        return children;
    },
    XAxis: (props: Parameters<typeof chart.axis>[0]) => {
        chart.axis(props);
        return null;
    },
    ReferenceLine: (props: Parameters<typeof chart.cursor>[0]) => {
        chart.cursor(props);
        return null;
    },
    Tooltip: (props: Parameters<typeof chart.tooltip>[0]) => {
        chart.tooltip(props);
        return null;
    },
    YAxis: () => null,
    CartesianGrid: () => null,
    Legend: () => null,
    Line: () => null
}));

function solve(scene: SceneConfig, parameters: Record<string, number> = {}) {
    const { result, error } = runSceneSimulation(scene, parameters);
    if (!result) throw new Error(error ?? '求解失败');
    return result;
}

const initial = useSimulationStore.getState();
afterEach(() => {
    cleanup();
    useSimulationStore.setState(initial);
    vi.clearAllMocks();
});

it.each([0.01, 0.1])('#211 复合场时长 %s 保留 1001 个位置样本及精确游标', duration => {
    const result = solve(em_combinedScene, { duration });
    const times = result.trajectories[0]!.map(point => point.t);
    useSimulationStore.setState({
        currentScene: em_combinedScene.id,
        selectedGraph: 'x_t',
        currentTime: times[1]!,
        simulationResult: result
    });

    render(<GraphPanel />);
    expect(chart.line.mock.lastCall?.[0].data.map(row => row['t'])).toEqual(times);
    expect(chart.axis.mock.lastCall?.[0].type).toBe('number');
    expect(chart.cursor.mock.lastCall?.[0].x).toBe(times[1]);
    act(() => useSimulationStore.setState({ currentTime: times[2]! }));
    expect(chart.cursor.mock.lastCall?.[0].x).toBe(times[2]);
    const format = chart.tooltip.mock.lastCall?.[0].labelFormatter;
    expect(format?.(times[1]!)).not.toBe(format?.(times[2]!));
});

it('#211 对比保留原始网格，并按覆盖区间内真实时刻插值', () => {
    const result = solve(em_combinedScene, { duration: 0.01 });
    const points = result.trajectories[0]!;
    const coarser = { ...result, trajectories: [points.filter((_, index) => index % 2 === 0 && index < 1000)] };
    const variants = [
        { paramValue: 1, result, color: 'blue' },
        { paramValue: 2, result, color: 'red' },
        { paramValue: 3, result: coarser, color: 'green' }
    ];
    useSimulationStore.setState({
        currentScene: em_combinedScene.id,
        selectedGraph: 'x_t',
        compareMode: true,
        compareResults: variants,
        simulationResult: result
    });
    render(<GraphPanel />);
    const rows = chart.line.mock.lastCall?.[0].data;
    expect(rows).toHaveLength(1001);
    expect(rows?.[1]?.['t']).toBe(points[1]!.t);
    expect(rows?.[1]?.['s0']).toBe(points[1]!.position.x);
    expect(rows?.[1]?.['s1']).toBe(points[1]!.position.x);
    expect(rows?.[1]?.['s2']).toBeCloseTo((points[0]!.position.x + points[2]!.position.x) / 2, 15);
    expect(rows?.at(-1)?.['s2']).toBeNull();
});

it.each([
    [force_compositionScene, 'F_theta', 'θ (°)'],
    [sliding_frictionScene, 'f_N', 'N (N)']
] as const)('#211 %s 保留非时间轴标签与类别语义', (scene, selectedGraph, label) => {
    useSimulationStore.setState({ currentScene: scene.id, simulationResult: solve(scene), selectedGraph });
    render(<GraphPanel />);
    expect(chart.line.mock.lastCall?.[0].data.length).toBeGreaterThan(1);
    expect(chart.axis.mock.lastCall?.[0].label.value).toBe(label);
    expect(chart.axis.mock.lastCall?.[0].type ?? 'category').toBe('category');
    expect(chart.cursor).not.toHaveBeenCalled();
});
