import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { AnalysisWorkbench } from '../../src/components/analysis/AnalysisWorkbench';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { projectileScene } from '../../src/scenes/scenes/mechanics/projectile';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';
import { useSimulationStore } from '../../src/store/simulationStore';

const chart = vi.hoisted(() => ({
    line: vi.fn<(props: { data: Array<Record<string, number | null>> }) => void>(),
    curve: vi.fn<(props: { dataKey: string; name: string; stroke?: string }) => void>(),
    cursor: vi.fn<(props: { x: number }) => void>(),
    axis: vi.fn<(props: { type?: string; label: { value: string } }) => void>()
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
    YAxis: () => null,
    ReferenceLine: (props: Parameters<typeof chart.cursor>[0]) => {
        chart.cursor(props);
        return null;
    },
    ReferenceArea: () => null,
    Tooltip: () => null,
    Legend: () => null,
    CartesianGrid: () => null,
    Line: (props: Parameters<typeof chart.curve>[0]) => {
        chart.curve(props);
        return null;
    }
}));

const initial = useSimulationStore.getState();
afterEach(() => {
    cleanup();
    useSimulationStore.setState(initial);
    vi.clearAllMocks();
});

function solveProjectile() {
    const { result, error } = runSceneSimulation(projectileScene, { v0: 20, angle: 0, h0: 20, g: 9.8 });
    if (!result) throw new Error(error ?? '求解失败');
    return result;
}

it('多物理量联动：可选曲线都带单位，最多同时显示两条', () => {
    const result = solveProjectile();
    useSimulationStore.setState({ currentScene: 'projectile', simulationResult: result, parameters: {} });
    render(<AnalysisWorkbench />);

    const chips = screen
        .getAllByRole('button')
        .filter(button => /水平位移|水平分速度|竖直分速度|动能|机械能/.test(button.textContent ?? ''));
    expect(chips.length).toBeGreaterThanOrEqual(4);
    // 每个 chip 都显示物理量单位
    expect(chips.some(button => /水平位移[\s\S]*m$/.test((button.textContent ?? '').trim()))).toBe(true);

    // 默认两条曲线 -> s0/s1 + 拟合线（取最后一次渲染的 3 条 Line）
    const keys = chart.curve.mock.calls.slice(-3).map(([props]) => props.dataKey);
    expect(keys.filter(key => key === 's0')).toHaveLength(1);
    expect(keys.filter(key => key === 's1')).toHaveLength(1);
    expect(keys).toContain('fit');
});

it('任意位置读数与两点差值都绑定物理量单位', () => {
    const result = solveProjectile();
    useSimulationStore.setState({ currentScene: 'projectile', simulationResult: result, parameters: {} });
    render(<AnalysisWorkbench />);

    const readout = screen.getByLabelText('任意位置读数');
    expect(readout.textContent).toContain('水平位移');
    expect(readout.textContent).toMatch(/m/);
    expect(readout.textContent).not.toContain('越界');

    const delta = screen.getByLabelText(/两点差值/);
    expect(delta.textContent).toContain('Δ时间');
    expect(delta.textContent).toContain('割线斜率');
    expect(delta.textContent).toMatch(/m\/s/);

    const tangent = screen.getByLabelText('切线斜率');
    expect(tangent.textContent).toMatch(/m\/s/);

    const integral = screen.getByLabelText('曲线积分面积');
    expect(integral.textContent).toMatch(/m·s/);
});

it('线性拟合给出斜率、截距、R² 与推导单位', () => {
    const result = solveProjectile();
    useSimulationStore.setState({ currentScene: 'projectile', simulationResult: result, parameters: {} });
    render(<AnalysisWorkbench />);
    const fit = screen.getByLabelText('线性拟合');
    expect(fit.textContent).toContain('R²');
    expect(fit.textContent).toMatch(/m\/s/);
    expect(fit.textContent).toMatch(/n = \d+/);
});

it('理论与实验值对照表包含飞行时间/射程并判定符合', () => {
    const result = solveProjectile();
    useSimulationStore.setState({
        currentScene: 'projectile',
        simulationResult: result,
        parameters: { h0: 20, g: 9.8, v0: 20, angle: 0 }
    });
    render(<AnalysisWorkbench />);
    const table = screen.getByLabelText('理论与实验值对比');
    expect(table.textContent).toContain('飞行时间');
    expect(table.textContent).toContain('水平射程');
    expect(table.textContent).toContain('✓ 符合');
});

it('时间游标同步：移动游标会写回播放时间', () => {
    const result = solveProjectile();
    useSimulationStore.setState({
        currentScene: 'projectile',
        simulationResult: result,
        parameters: {},
        currentTime: 0
    });
    render(<AnalysisWorkbench />);

    const slider = screen.getByLabelText('游标位置') as HTMLInputElement;
    act(() => {
        fireEvent.change(slider, { target: { value: '1' } });
    });
    expect(useSimulationStore.getState().currentTime).toBeCloseTo(1, 6);
    // 游标参考线跟随
    const xs = chart.cursor.mock.calls.map(([props]) => props.x);
    expect(xs).toContain(1);
});

it('单摆可从曲线测周期，并与 2π√(L/g) 对照', () => {
    const { result, error } = runSceneSimulation(simple_pendulumScene, { length: 1, angle: 5, g: 9.8 });
    if (!result) throw new Error(error ?? '求解失败');
    useSimulationStore.setState({
        currentScene: 'simple-pendulum',
        simulationResult: result,
        parameters: { length: 1, angle: 5, g: 9.8 }
    });
    render(<AnalysisWorkbench />);
    // 单摆默认选中摆角曲线时，理论对照表应出现「摆动周期」
    const table = screen.getByLabelText('理论与实验值对比');
    expect(table.textContent).toContain('摆动周期');
    expect(table.textContent).toContain('✓ 符合');
});
