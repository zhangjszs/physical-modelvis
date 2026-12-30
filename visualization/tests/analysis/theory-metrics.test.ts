import { beforeAll, describe, expect, it } from 'vitest';
import { loadAllScenes, getSceneSync } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { CLASSROOM_SCRIPTS } from '../../src/scenes/classroomScripts';
import { buildAnalysisSeries } from '../../src/analysis/buildAnalysisSeries';
import { theoryMetricsOf } from '../../src/analysis/theoryMetrics';

/**
 * 理论值 / 实验值对照的物理回归：
 * 每个登记的预设都用「场景默认演示参数」跑真实引擎，再比较
 *   - 理论值：只由参数按教材公式计算；
 *   - 实验值：只由引擎输出序列/轨迹取数。
 * 相对误差超过容差即判失败 —— 这条断言同时守住公式与取数两侧。
 */
describe('理论值 / 实验值对照', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    const cases = Object.values(CLASSROOM_SCRIPTS).flatMap(script =>
        theoryMetricsOf(script.sceneId).map(preset => ({ script, preset }))
    );

    it('至少为核心实验覆盖 18 个可对照指标', () => {
        expect(cases.length).toBeGreaterThanOrEqual(18);
    });

    for (const { script, preset } of cases) {
        it(`${script.sceneId} · ${preset.label} 理论值与实验值一致`, () => {
            const scene = getSceneSync(script.sceneId)!;
            const { result, error } = runSceneSimulation(scene, { ...script.demoParams });
            expect(error ?? null, `${script.sceneId} 求解失败`).toBeNull();
            expect(result).toBeTruthy();

            const series = buildAnalysisSeries(result, script.sceneId);
            const theoretical = preset.theoretical({ ...script.demoParams });
            const measured = preset.measured({ result: result!, series, params: { ...script.demoParams } });

            expect(theoretical, `${preset.id} 理论值缺失`).not.toBeNull();
            expect(measured, `${preset.id} 实验值缺失`).not.toBeNull();

            const scale = Math.max(Math.abs(theoretical!), Math.abs(measured!), 1e-12);
            const relative = Math.abs(measured! - theoretical!) / scale;
            const tolerance = preset.tolerance ?? 0.05;
            expect(
                relative,
                `${preset.id}: 理论=${theoretical} 实验=${measured} 相对误差=${relative}`
            ).toBeLessThanOrEqual(tolerance);
        });
    }

    it('斜抛（场景默认 v₀=20、θ=45°、h₀=2）的飞行时间与射程同样吻合', () => {
        const scene = getSceneSync('projectile')!;
        const params = { v0: 20, angle: 45, h0: 2, g: 9.8 };
        const { result } = runSceneSimulation(scene, params);
        const series = buildAnalysisSeries(result, 'projectile');
        for (const preset of theoryMetricsOf('projectile')) {
            const theoretical = preset.theoretical(params)!;
            const measured = preset.measured({ result: result!, series, params })!;
            expect(Math.abs(measured - theoretical) / Math.abs(theoretical)).toBeLessThanOrEqual(0.01);
        }
    });
});
