import { expect, it } from 'vitest';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { extractGraphSeries } from '../../src/adapters/simulationResultAdapter';
import { simple_pendulumScene } from '../../src/scenes/scenes/mechanics/simple-pendulum';

it('#209 单摆 a-t 从引擎读取过底点的总加速度', () => {
    const { result } = runSceneSimulation(simple_pendulumScene, { length: 1, angle: 45 });
    if (!result) throw new Error('单摆求解失败');
    const [series] = extractGraphSeries(result, 'a_t');
    expect(series?.unit).toBe('m/s²');
    const sample = series?.data[574];
    expect(sample?.t).toBeCloseTo(5.74, 9);
    expect(sample?.value).toBeCloseTo(5.74, 2);
});
