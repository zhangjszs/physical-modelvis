import { describe, expect, it } from 'vitest';
import { alpha_scatteringScene } from '../../src/scenes/scenes/modern/alpha-scattering';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { drawAlphaScatteringScene } from '../../src/rendering/nuclearScenes';
import { createRecordingCanvas } from '../utils/canvasMock';

describe('α 散射板书使用引擎的同一条示意径迹', () => {
    it('起点、中点、终点粒子位置按同一 fm 比例映射，读数显示引擎时间与粒子计数', () => {
        const { result, error } = runSceneSimulation(alpha_scatteringScene, {
            alphaEnergy: 5,
            targetZ: 13,
            duration: 10
        });
        expect(error).toBeNull();
        const rec = createRecordingCanvas({ width: 368, height: 460 });
        const particles = (currentTime: number) => {
            rec.reset();
            drawAlphaScatteringScene({
                ctx: rec.ctx,
                width: 368,
                height: 460,
                isDark: true,
                params: {},
                simulationResult: result,
                currentTime
            });
            return rec
                .filter('arc')
                .filter(call => call.args[2] === 4)
                .map(call => call.args as number[]);
        };
        const start = particles(0);
        const bend = particles(5);
        const end = particles(10);
        expect(start).toHaveLength(5);
        expect(bend).toHaveLength(5);
        expect(end).toHaveLength(5);
        const scale = (bend[0]![0]! - start[0]![0]!) / 100;
        expect(scale).toBeGreaterThan(0);
        result!.trajectories.forEach((track, index) => {
            const mid = track[10]!.position;
            const last = track.at(-1)!.position;
            expect(bend[index]![0]! - start[index]![0]!).toBeCloseTo(100 * scale, 5);
            expect(bend[index]![1]).toBeCloseTo(start[index]![1]!, 5);
            expect(end[index]![0]! - bend[index]![0]!).toBeCloseTo((last.x - mid.x) * scale, 5);
            expect(end[index]![1]! - bend[index]![1]!).toBeCloseTo(-(last.y - mid.y) * scale, 5);
        });
        expect(rec.texts).toContain('Z');
        expect(rec.texts).toContain('13');
        expect(rec.texts).toContain('N');
        expect(rec.texts).toContain('100');
        expect(rec.texts).toContain('t');
        expect(rec.texts).toContain('10.00 / 10.00 s');
        expect(rec.texts).not.toContain('Au');
    });

    it('没有引擎结果时，不编造粒子、总数或播放时长', () => {
        const rec = createRecordingCanvas({ width: 298, height: 460 });
        drawAlphaScatteringScene({
            ctx: rec.ctx,
            width: 298,
            height: 460,
            isDark: true,
            params: { targetZ: 79 },
            simulationResult: null,
            currentTime: 0
        });
        expect(rec.filter('arc').filter(call => call.args[2] === 4)).toHaveLength(0);
        expect(rec.texts).toContain('暂无引擎径迹');
        expect(rec.texts).toContain('N');
        expect(rec.texts).toContain('暂无结果');
        expect(rec.texts).toContain('t');
        expect(rec.texts).toContain('—');
    });
});
