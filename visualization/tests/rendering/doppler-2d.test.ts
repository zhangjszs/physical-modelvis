import { beforeAll, describe, expect, it } from 'vitest';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { drawDopplerScene } from '../../src/rendering/waveOptScenes';
import { createRecordingCanvas } from '../utils/canvasMock';

describe('#201 doppler-effect 2D 渲染器读取 sourceFreq / soundSpeed 并与引擎联动', () => {
    beforeAll(async () => {
        await loadAllScenes();
    });

    it('修改 sourceFreq / soundSpeed 同步更新 2D HUD 读数与波前圆半径', () => {
        const sc = getSceneSync('doppler-effect')!;
        expect(sc).toBeDefined();

        const p1 = { soundSpeed: 340, sourceFreq: 500, sourceSpeed: 30, dirAngle: 0, duration: 10 };
        const sim1 = runSceneSimulation(sc, p1);
        expect(sim1.error).toBeNull();

        const rec1 = createRecordingCanvas();
        drawDopplerScene({
            ctx: rec1.ctx,
            width: 800,
            height: 500,
            isDark: false,
            params: p1,
            currentTime: 1.2,
            simulationResult: sim1.result
        });
        const texts1 = rec1
            .filter('fillText')
            .map(c => String(c.args[0] ?? ''))
            .join(' | ');
        expect(texts1).toContain('f₀=500Hz');
        expect(texts1).toContain('v=340m/s');
        expect(texts1).toContain("f'=548.39 Hz");
        const waveRadii1 = rec1
            .filter('arc')
            .map(c => Number(c.args[2]))
            .filter(r => r > 12);
        expect(waveRadii1.length).toBeGreaterThanOrEqual(3);

        // 提高声源频率与声速，确认 HUD 与波前半径均响应变化
        const p2 = { soundSpeed: 380, sourceFreq: 1200, sourceSpeed: 60, dirAngle: 0, duration: 10 };
        const sim2 = runSceneSimulation(sc, p2);
        expect(sim2.error).toBeNull();

        const rec2 = createRecordingCanvas();
        drawDopplerScene({
            ctx: rec2.ctx,
            width: 800,
            height: 500,
            isDark: false,
            params: p2,
            currentTime: 1.2,
            simulationResult: sim2.result
        });
        const texts2 = rec2
            .filter('fillText')
            .map(c => String(c.args[0] ?? ''))
            .join(' | ');
        expect(texts2).toContain('f₀=1200Hz');
        expect(texts2).toContain('v=380m/s');
        expect(texts2).toContain('v_s=60m/s');
        const expectedFront = ((1200 * 380) / (380 - 60)).toFixed(2);
        expect(texts2).toContain(`f'=${expectedFront} Hz`);

        const waveRadii2 = rec2
            .filter('arc')
            .map(c => Number(c.args[2]))
            .filter(r => r > 12);
        expect(waveRadii2.length).toBeGreaterThanOrEqual(3);
        expect(waveRadii2[0]).not.toBeCloseTo(waveRadii1[0]!, 1);

        // 无引擎结果兜底同样读取 sourceFreq / soundSpeed，不回退到 f₀=1Hz
        const recFallback = createRecordingCanvas();
        drawDopplerScene({
            ctx: recFallback.ctx,
            width: 800,
            height: 500,
            isDark: false,
            params: p2,
            currentTime: 1.2,
            simulationResult: null
        });
        const textsFallback = recFallback
            .filter('fillText')
            .map(c => String(c.args[0] ?? ''))
            .join(' | ');
        expect(textsFallback).toContain('f₀=1200Hz');
        expect(textsFallback).toContain('v=380m/s');
        expect(textsFallback).toContain(`f'=${expectedFront} Hz`);

        // 声源超声速且向后观察时，后方仍可计算，前方不能用 ε 伪造有限频率。
        const pSonic = { soundSpeed: 300, sourceFreq: 600, sourceSpeed: 310, dirAngle: 180, duration: 10 };
        const simSonic = runSceneSimulation(sc, pSonic);
        expect(simSonic.error).toBeNull();
        for (const result of [simSonic.result, null]) {
            const recSonic = createRecordingCanvas();
            drawDopplerScene({
                ctx: recSonic.ctx,
                width: 800,
                height: 500,
                isDark: false,
                params: pSonic,
                currentTime: 0.2,
                simulationResult: result
            });
            const texts = recSonic
                .filter('fillText')
                .map(c => String(c.args[0] ?? ''))
                .join(' | ');
            expect(texts).toContain('前: 公式不适用');
            expect(texts).toContain("后: f'=295.08 Hz");
        }
    });
});
