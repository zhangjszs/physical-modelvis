import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { extractGraphSeries } from '../../src/adapters/simulationResultAdapter';
import { GraphPanel } from '../../src/components/charts/GraphPanel';
import { em_combinedScene } from '../../src/scenes/scenes/electromagnetism/em-combined';
import { collisionScene } from '../../src/scenes/scenes/mechanics/collision';
import { force_compositionScene } from '../../src/scenes/scenes/mechanics/force-composition';
import { sliding_frictionScene } from '../../src/scenes/scenes/mechanics/sliding-friction';
import { useSimulationStore } from '../../src/store/simulationStore';
import type { SceneConfig } from '../../src/types/visualization';

const chart = vi.hoisted(() => ({
    line: vi.fn<(props: { data: Array<Record<string, number | null>> }) => void>(),
    curve: vi.fn<(props: { type?: string }) => void>(),
    axis: vi.fn<
        (props: { type?: string; label: { value: string }; tickFormatter?: (value: number) => string }) => void
    >(),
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
    Line: (props: Parameters<typeof chart.curve>[0]) => {
        chart.curve(props);
        return null;
    }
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

it('碰撞速度对比用碰前值补齐异步网格，碰撞同刻跳至碰后值', () => {
    const first = solve(collisionScene, { duration: 3, v1: 5, v2: -5 });
    const second = solve(collisionScene, { duration: 2.5, v1: 5, v2: -5 });
    useSimulationStore.setState({
        currentScene: 'collision',
        selectedGraph: 'vx_t',
        compareMode: true,
        compareResults: [
            { paramValue: 3, result: first, color: 'blue' },
            { paramValue: 2.5, result: second, color: 'red' }
        ],
        simulationResult: first
    });
    render(<GraphPanel />);
    const rows = chart.line.mock.lastCall?.[0].data;
    expect(rows?.find(row => row['t'] === 0.399)).toEqual({ t: 0.399, s0: 5, s1: 5 });
    expect(rows?.find(row => row['t'] === 0.4)).toEqual({ t: 0.4, s0: -5, s1: -5 });
    expect(rows?.at(-1)).toEqual({ t: 3, s0: -5, s1: null });
    expect(chart.curve.mock.calls.map(([props]) => props.type)).toEqual(['stepAfter', 'stepAfter']);
});

it.each([
    [force_compositionScene, 'F_theta', 'θ (°)', 13, '6.5', 'θ = 6.5 °'],
    [sliding_frictionScene, 'f_N', 'N (N)', 5, '0.49', 'N = 0.49 N']
] as const)('#211 %s 的单组类别轴刻度和提示去除浮点长尾', (scene, selectedGraph, label, index, tick, tooltip) => {
    const result = solve(scene);
    const sample = extractGraphSeries(result, selectedGraph)[0]!.data[index]!;
    useSimulationStore.setState({ currentScene: scene.id, simulationResult: result, selectedGraph });
    render(<GraphPanel />);
    expect(chart.line.mock.lastCall?.[0].data.length).toBeGreaterThan(1);
    const axis = chart.axis.mock.lastCall?.[0];
    expect(axis?.label.value).toBe(label);
    expect(axis?.type ?? 'category').toBe('category');
    expect(chart.tooltip.mock.lastCall?.[0].labelFormatter(sample.t)).toBe(tooltip);
    expect(axis?.tickFormatter?.(sample.t)).toBe(tick);
    expect(chart.cursor).not.toHaveBeenCalled();
});

it('#211 f–N 对比的 1 kg 和 3 kg 共享同一正压力类别', () => {
    const lighter = solve(sliding_frictionScene, { mass: 1 });
    const heavier = solve(sliding_frictionScene, { mass: 3 });
    const lighterSample = extractGraphSeries(lighter, 'f_N')[0]!.data[3]!;
    const heavierSample = extractGraphSeries(heavier, 'f_N')[0]!.data[1]!;
    useSimulationStore.setState({
        currentScene: sliding_frictionScene.id,
        selectedGraph: 'f_N',
        simulationResult: lighter,
        compareMode: true,
        compareResults: [
            { paramValue: 1, result: lighter, color: 'blue' },
            { paramValue: 3, result: heavier, color: 'red' }
        ]
    });
    render(<GraphPanel />);
    const rows = chart.line.mock.lastCall?.[0].data;
    expect(rows).toHaveLength(335);
    expect(rows?.slice(0, 5).map(row => row['t'])).toEqual([0, 0.098, 0.196, 0.294, 0.392]);
    expect(rows?.[3]).toEqual({ t: 0.294, s0: lighterSample.value, s1: heavierSample.value });
    expect(rows?.[1]?.['s1']).toBeCloseTo(0.0294, 12);
    expect(rows?.at(-1)?.['s0']).toBeNull();
    expect(chart.tooltip.mock.lastCall?.[0].labelFormatter(0.294)).toBe('N = 0.294 N');
    expect(chart.cursor).not.toHaveBeenCalled();
});

it('#211 F–θ 对比按夹角对齐合力，保留类别轴端点', () => {
    const first = solve(force_compositionScene, { f1: 3 });
    const second = solve(force_compositionScene, { f1: 4 });
    useSimulationStore.setState({
        currentScene: force_compositionScene.id,
        selectedGraph: 'F_theta',
        simulationResult: first,
        compareMode: true,
        compareResults: [
            { paramValue: 3, result: first, color: 'blue' },
            { paramValue: 4, result: second, color: 'red' }
        ]
    });
    render(<GraphPanel />);
    const rows = chart.line.mock.lastCall?.[0].data;
    expect(rows?.map(row => row['t'])).toEqual(Array.from({ length: 361 }, (_, index) => index / 2));
    expect(rows?.[180]?.['s0']).toBeCloseTo(5, 14);
    expect(rows?.[180]?.['s1']).toBeCloseTo(Math.hypot(4, 4), 14);
    expect(rows?.at(-1)?.['s0']).toBeCloseTo(1, 14);
    expect(rows?.at(-1)?.['s1']).toBeCloseTo(0, 14);
    expect(chart.tooltip.mock.lastCall?.[0].labelFormatter(6.5)).toBe('θ = 6.5 °');
    expect(chart.cursor).not.toHaveBeenCalled();
});

it('时间刻度压缩显示，不降低提示精度', () => {
    const result = solve(em_combinedScene, { duration: 0.1 });
    useSimulationStore.setState({ currentScene: em_combinedScene.id, simulationResult: result, selectedGraph: 'x_t' });
    render(<GraphPanel />);
    expect(chart.axis.mock.lastCall?.[0].tickFormatter?.(3.02124771093)).toBe('3.02125');
    expect(chart.tooltip.mock.lastCall?.[0].labelFormatter(3.02124771093)).toBe('t = 3.02124771093 s');
});
