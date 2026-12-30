/**
 * 声波波形渲染的物理一致性 (WP02–WP03 第二增量 C)。
 *
 * 审计事故: 横轴是空间距离 (m), 画布是像素, 旧实现直接把波速 v (m/s) 当 px/s,
 * 于是每像素恰好前进一个周期, 逐列采样恒为同一相位 —— 826px 的画布上曲线
 * y 恒为 206, 波形退化成一条直线。
 *
 * 这里锁: 波形由引擎时域数据驱动; 振幅/波长与参数一致; 高频不会被采样成直线;
 * 零振幅明确标注为「无声」而不是渲染失败。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { getSceneSync, loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { drawSoundWaveformScene } from '../../src/rendering/waveOptScenes';
import { createRecordingCanvas } from '../utils/canvasMock';
import type { CanvasCall } from '../utils/canvasMock';

const W = 900;
const H = 600;

beforeAll(async () => {
    await loadAllScenes();
});

function draw(overrides: Record<string, number> = {}, time = 0) {
    const config = getSceneSync('sound-waveform')!;
    const params = { ...Object.fromEntries(config.parameters.map(p => [p.name, p.value])), ...overrides };
    const { result, error } = runSceneSimulation(config, params);
    if (!result || error) throw new Error(error ?? 'sound-waveform 引擎结果缺失');
    const rec = createRecordingCanvas({ width: W, height: H });
    drawSoundWaveformScene({
        ctx: rec.ctx,
        width: W,
        height: H,
        isDark: true,
        params,
        simulationResult: result,
        currentTime: time
    });
    return { rec, params, result };
}

/** 最长折线 (波形本体) 的像素采样 */
function waveLine(calls: CanvasCall[]): Array<{ x: number; y: number }> {
    const runs: CanvasCall[][] = [];
    let run: CanvasCall[] = [];
    for (const call of calls) {
        if (call.name === 'moveTo') {
            if (run.length) runs.push(run);
            run = [];
        } else if (call.name === 'lineTo') {
            run.push(call);
        } else if (call.name === 'stroke' || call.name === 'fill') {
            if (run.length) runs.push(run);
            run = [];
        }
    }
    if (run.length) runs.push(run);
    const best = runs.sort((a, b) => b.length - a.length)[0] ?? [];
    return best.map(c => ({ x: Number(c.args[0]), y: Number(c.args[1]) }));
}

describe('声波波形: 波形由引擎数据与真实单位驱动', () => {
    it('默认 440 Hz: 振幅约 40 px, 不再是一条直线', () => {
        const { rec } = draw();
        const line = waveLine(rec.calls);
        expect(line.length).toBeGreaterThan(W * 0.9);
        const ys = line.map(p => p.y);
        const amplitude = (Math.max(...ys) - Math.min(...ys)) / 2;
        expect(amplitude).toBeGreaterThan(25);
        expect(amplitude).toBeLessThan(45);
    });

    it('一个波长的像素宽度与画面标注的演示比例一致', () => {
        const { rec, params } = draw();
        const lambda = (params['waveSpeed'] ?? 340) / (params['frequency'] ?? 440);
        const line = waveLine(rec.calls);
        const center = H / 2;
        // 统计向正方向穿越中心线的 x, 相邻间隔即一个波长对应的像素
        const crossings: number[] = [];
        for (let i = 1; i < line.length; i++) {
            const a = line[i - 1]!.y - center;
            const b = line[i]!.y - center;
            if (a <= 0 && b > 0) crossings.push(line[i]!.x);
        }
        expect(crossings.length).toBeGreaterThan(6);
        const pitch = (crossings.at(-1)! - crossings[0]!) / (crossings.length - 1);
        const label = rec.texts.find(t => t.includes('演示比例'))!;
        const pxPerMeter = Number(label.match(/1 m = (\d+) px/)![1]);
        expect(pitch).toBeCloseTo(lambda * pxPerMeter, 0);
        // 比例必须写明, 且与默认 40 px/m 一致 (默认 λ×40 > 24 px 不需要放大)
        expect(pxPerMeter).toBe(40);
    });

    it('极端高频 5000 Hz: 自适应放大后仍可分辨, 标注实际比例', () => {
        const { rec, params } = draw({ frequency: 5000 });
        const line = waveLine(rec.calls);
        const ys = line.map(p => p.y);
        expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(20);
        const lambda = (params['waveSpeed'] ?? 340) / 5000;
        const label = rec.texts.find(t => t.includes('演示比例'))!;
        const pxPerMeter = Number(label.match(/1 m = (\d+) px/)![1]);
        // 保证一个波长至少 24 px
        expect(lambda * pxPerMeter).toBeGreaterThanOrEqual(23.5);
        expect(pxPerMeter).toBeGreaterThan(40);
    });

    it('零振幅: 画成基线并明确标注「无声波」, 不伪造波形', () => {
        const { rec } = draw({ amplitude: 0 });
        const line = waveLine(rec.calls);
        const ys = line.map(p => p.y);
        expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.5);
        expect(rec.texts.join(' | ')).toContain('无声波');
    });

    it('复合音与纯音的绘制数据不同 (渲染消费引擎谐波, 不只画基频)', () => {
        const pure = waveLine(draw({ waveType: 0 }).rec.calls).map(p => p.y);
        const complex = waveLine(draw({ waveType: 1, harmonic1: 0.5, harmonic2: 0.25 }).rec.calls).map(p => p.y);
        expect(complex.length).toBe(pure.length);
        const meanAbsDiff = pure.reduce((s, y, i) => s + Math.abs(y - complex[i]!), 0) / pure.length;
        expect(meanAbsDiff).toBeGreaterThan(1);
    });

    it('画面显示引擎采样间隔与每周期点数', () => {
        const { rec } = draw();
        const text = rec.texts.join(' | ');
        expect(text).toMatch(/引擎采样: Δt = .* ms · 每周期 .* 点/);
    });
});
