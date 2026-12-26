import { cleanup, render, screen, waitFor, act } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { ModelChartPanel } from '../../src/components/charts/ModelChartPanel';
import { StateInspector } from '../../src/components/simulation/StateInspector';
import { thermistorScene } from '../../src/scenes/scenes/electromagnetism/thermistor';
import { useSimulationStore } from '../../src/store/simulationStore';
import {
    NON_SPATIAL_SCENES,
    NON_KINEMATIC_SPATIAL_SCENES,
    NATIVE_CHART_MOTION_SCENES,
    usesSpatialTrajectory,
    usesKinematicState,
    usesNativeModelChart
} from '../../src/utils/trajectoryPresentation';
import { nativeSeriesOf } from '../../src/utils/nativeChartPresentation';
import { getScenesSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { DataDrawer } from '../../src/components/workbench/DataDrawer';

const initial = useSimulationStore.getState();
afterEach(() => {
    cleanup();
    useSimulationStore.setState(initial);
});

it('传感器图表使用引擎原始单位而非米和秒', () => {
    const solved = runSceneSimulation(thermistorScene, {});
    expect(solved.result).toBeTruthy();
    useSimulationStore.setState({ currentScene: thermistorScene.id, simulationResult: solved.result });
    render(
        <>
            <ModelChartPanel />
            <StateInspector />
        </>
    );
    expect(screen.getByText(/模型原始图表/)).toBeTruthy();
    expect(screen.getAllByText(/Ω/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/K/).length).toBeGreaterThan(0);
    expect(screen.queryByText('位置 x')).toBeNull();
    expect(usesSpatialTrajectory('thermistor')).toBe(false);
    expect(usesSpatialTrajectory('alpha-scattering')).toBe(true);
});

it('逐模型检查已迁移场景的真实引擎图表和非运动状态', async () => {
    await loadAllScenes();
    const ids = [...NON_SPATIAL_SCENES, ...NON_KINEMATIC_SPATIAL_SCENES, ...NATIVE_CHART_MOTION_SCENES];
    expect(new Set(ids).size).toBe(ids.length);
    const scenes = getScenesSync();
    for (const id of ids) {
        const scene = scenes.find(s => s.id === id);
        expect(scene, id).toBeDefined();
        const result = runSceneSimulation(scene!, {}).result;
        expect(result, id).toBeTruthy();
        expect(usesNativeModelChart(id), id).toBe(id !== 'force-composition');
        const entries = nativeSeriesOf(result);
        expect(entries.length, id).toBeGreaterThan(0);
        for (const entry of entries) {
            expect(entry.points.length, `${id}/${entry.key}`).toBeGreaterThan(0);
            expect(entry.series.xLabel.length, id).toBeGreaterThan(0);
            expect(entry.series.yLabel.length, id).toBeGreaterThan(0);
        }
    }
    for (const id of ['projectile', 'brownian-motion', 'forced-vibration-freq']) {
        expect(usesSpatialTrajectory(id), id).toBe(true);
        expect(usesKinematicState(id), id).toBe(true);
        expect(usesNativeModelChart(id), id).toBe(false);
    }
    for (const id of NON_KINEMATIC_SPATIAL_SCENES) {
        expect(usesSpatialTrajectory(id), id).toBe(true);
        expect(usesKinematicState(id), id).toBe(false);
    }
    expect(usesKinematicState('doppler-effect')).toBe(true);
}, 15000);

it('电容别名去重，不显示空的放电对数曲线；能量、材料保留离散含义', async () => {
    await loadAllScenes();
    const solve = (id: string) =>
        runSceneSimulation(
            getScenesSync().find(s => s.id === id)!,
            {}
        ).result;
    const rc = nativeSeriesOf(solve('capacitor-charge'));
    expect(rc.map(x => x.key)).toEqual(['x_t', 'y_t', 'vx_t']);
    const energy = nativeSeriesOf(solve('energy-transformation'));
    expect(energy.map(x => x.key)).toEqual(['x_t', 'y_t', 'v_t']);
    expect(energy[0]!.style.categories).toEqual({ 1: '输入', 2: '有用输出', 3: '损耗' });
    expect(energy[0]!.points.map(p => p.y)).toEqual([100, 85, 15]);
    const materials = nativeSeriesOf(solve('resistance-law')).find(x => x.style.categories);
    expect(materials?.style.categories).toEqual({ 1: '铜', 2: '铁', 3: '镍铬合金' });
    const spectrum = nativeSeriesOf(solve('em-spectrum'));
    expect(spectrum.find(x => x.key === 'spectrum_curve')?.style.logX).toBe(true);
});

it('工作台数据抽屉按模型展示真实物理量，并在切换时保持真实运动状态', async () => {
    await loadAllScenes();
    const photoelectric = getScenesSync().find(s => s.id === 'photoelectric')!;
    useSimulationStore.setState({
        currentScene: photoelectric.id,
        simulationResult: runSceneSimulation(photoelectric, {}).result
    });
    const { rerender } = render(<DataDrawer />);
    expect(await screen.findByText('模型原始图表')).toBeTruthy();
    expect(screen.getAllByText(/THz/).length).toBeGreaterThan(0);
    expect(screen.queryByText('位置 x')).toBeNull();
    expect(screen.queryByText('速度 vx')).toBeNull();
    const projectile = getScenesSync().find(s => s.id === 'projectile')!;
    act(() =>
        useSimulationStore.setState({
            currentScene: projectile.id,
            simulationResult: runSceneSimulation(projectile, {}).result
        })
    );
    rerender(<DataDrawer />);
    expect(await screen.findByText('位置 x')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('模型原始图表')).toBeNull(), { timeout: 10000 });
});

it('力合成交互图保留，扭秤/月地为静态物理量，α 散射径迹为 fm 而非米', async () => {
    await loadAllScenes();
    const solve = (id: string) =>
        runSceneSimulation(
            getScenesSync().find(s => s.id === id)!,
            {}
        ).result!;
    for (const id of ['force-composition', 'cavendish', 'moon-earth-test']) {
        expect(usesSpatialTrajectory(id)).toBe(false);
        expect(usesKinematicState(id)).toBe(false);
    }
    expect(usesNativeModelChart('force-composition')).toBe(false);
    expect(usesSpatialTrajectory('alpha-scattering')).toBe(true);
    expect(usesKinematicState('alpha-scattering')).toBe(false);
    const lunar = nativeSeriesOf(solve('moon-earth-test')).find(s => s.key === 'moon-earth-data')!;
    expect(lunar.style.categories).toEqual({ 1: '月球向心加速度', 2: 'g/3600', 3: 'g(R/r)²' });
    expect(lunar.points).toHaveLength(3);
    const alpha = nativeSeriesOf(solve('alpha-scattering'));
    expect(alpha.every(series => series.style.discrete)).toBe(true);
    expect(alpha.some(series => series.series.xUnit === 'fm')).toBe(true);
});

it('引擎未定义的扫描区间必须断开曲线', async () => {
    await loadAllScenes();
    const result = runSceneSimulation(
        getScenesSync().find(s => s.id === 'doppler-effect')!,
        {}
    ).result!;
    const series = nativeSeriesOf(result).find(s => s.key === 'fprime_vs_theta')!.series;
    const points = [
        { x: 0, y: 500 },
        { x: 10, y: 502 },
        { x: NaN, y: NaN },
        { x: 30, y: 504 },
        { x: 40, y: 501 }
    ];
    const changed = { ...result, charts: { ...result.charts, fprime_vs_theta: { ...series, points } } };
    const plot = nativeSeriesOf(changed).find(s => s.key === 'fprime_vs_theta')!;
    expect(plot.segments.map(segment => segment.length)).toEqual([2, 2]);
    expect(plot.points.map(p => p.x)).toEqual([0, 10, 30, 40]);
});
