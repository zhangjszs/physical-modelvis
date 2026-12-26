import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { ModelChartPanel } from '../../src/components/charts/ModelChartPanel';
import { StateInspector } from '../../src/components/simulation/StateInspector';
import { thermistorScene } from '../../src/scenes/scenes/electromagnetism/thermistor';
import { useSimulationStore } from '../../src/store/simulationStore';
import { usesSpatialTrajectory } from '../../src/utils/trajectoryPresentation';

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
