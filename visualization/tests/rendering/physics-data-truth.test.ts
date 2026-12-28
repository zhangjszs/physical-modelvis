/**
 * WP02 渲染层数据真源回归 — 画面元素必须由引擎数据与真实量程决定。
 *
 * 覆盖 WP01 审计确认的三处「数据失真」:
 *   1. 声波波形: 行波快照的 px↔m 换算错, 每像素恰好前进一个周期 → 波形恒为直线;
 *   2. 小灯泡伏安特性: 纵轴量程误取短路电流 E/r, 曲线被压在底部 9% 且两轴无刻度;
 *   3. 光控开关: 临界照度虚线(按 log 定位)与曲线(退化线性)坐标系不一致。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { loadAllScenes, getSceneSync } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import { drawSoundWaveformScene } from '../../src/rendering/waveOptScenes';
import { drawBulbVIScene } from '../../src/rendering/electricCircuitScenes';
import { drawLightControlSwitchScene } from '../../src/rendering/sensorApplicationScenes';
import { drawThermistorScene, drawPhotoresistorScene } from '../../src/rendering/sensorElementScenes';
import { miniChartDomain, miniChartY } from '../../src/rendering/renderingUtils';
import { createRecordingCanvas } from '../utils/canvasMock';
import type { CanvasCall } from '../utils/canvasMock';

const W = 900;
const H = 600;

function simulate(sceneId: string) {
    const config = getSceneSync(sceneId)!;
    const params = Object.fromEntries(config.parameters.map(p => [p.name, p.value]));
    const { result, error } = runSceneSimulation(config, params);
    if (!result || error) throw new Error(error ?? `${sceneId} 引擎结果缺失`);
    return { params, result };
}

/** 取出最长的一段连续 lineTo (即被 stroke 的折线主体) */
function longestPolyline(calls: CanvasCall[]): CanvasCall[] {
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
    return runs.sort((a, b) => b.length - a.length)[0] ?? [];
}

beforeAll(async () => {
    await loadAllScenes();
});

describe('声波波形: 行波快照必须按 px/m 换算', () => {
    it('默认 f=440 Hz 时波形不得退化为直线', () => {
        const { params, result } = simulate('sound-waveform');
        const rec = createRecordingCanvas({ width: W, height: H });
        drawSoundWaveformScene({
            ctx: rec.ctx,
            width: W,
            height: H,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const line = longestPolyline(rec.calls);
        const ys = line.map(c => Number(c.args[1]));
        expect(ys.length).toBeGreaterThan(W * 0.8);
        const amplitude = (Math.max(...ys) - Math.min(...ys)) / 2;
        // 振幅参数 0.8 → 50*0.8 = 40 px; 留出插值余量要求 ≥ 25 px
        expect(amplitude).toBeGreaterThan(25);
        expect(amplitude).toBeLessThan(45);
    });

    it('画面明示横轴为距离与演示比例 (非等比实景)', () => {
        const { params, result } = simulate('sound-waveform');
        const rec = createRecordingCanvas({ width: W, height: H });
        drawSoundWaveformScene({
            ctx: rec.ctx,
            width: W,
            height: H,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0.1
        });
        expect(rec.texts.some(t => /横轴: 距离 x \(演示比例 1 m = 40 px\)/.test(t))).toBe(true);
    });
});

describe('小灯泡伏安特性: 量程取数据上限并给出两轴刻度', () => {
    it('曲线占图高 ≥ 60% (旧版仅 8.3%)', () => {
        const { params, result } = simulate('bulb-vi');
        const rec = createRecordingCanvas({ width: W, height: H });
        drawBulbVIScene({
            ctx: rec.ctx,
            width: W,
            height: H,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const line = longestPolyline(rec.calls);
        const ys = line.map(c => Number(c.args[1]));
        const plotHeight = H - 50 - 76;
        expect((Math.max(...ys) - Math.min(...ys)) / plotHeight).toBeGreaterThan(0.6);
    });

    it('两轴都有数值刻度 (旧版只有轴名)', () => {
        const { params, result } = simulate('bulb-vi');
        const rec = createRecordingCanvas({ width: W, height: H });
        drawBulbVIScene({
            ctx: rec.ctx,
            width: W,
            height: H,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        const numeric = rec.texts.filter(t => /^-?\d+(\.\d+)?$/.test(t));
        expect(numeric.length).toBeGreaterThanOrEqual(8);
        expect(rec.texts).toContain('电压 U (V)');
        expect(rec.texts).toContain('电流 I (A)');
    });

    it('工作点与解析解一致, 内阻只计入负载线一次', () => {
        const { params, result } = simulate('bulb-vi');
        // 独立解析核对 (不读引擎诊断): 灯泡 U = I·R₀(1+αU), 负载线 I=(E−U)/r。
        const E = params['emf']!;
        const r = params['r']!;
        const R0 = params['R_bulb']!;
        const alpha = 0.01;
        const curveAt = (u: number) => u / (R0 * (1 + alpha * u));
        let lo = 0;
        let hi = E;
        for (let k = 0; k < 200; k++) {
            const mid = (lo + hi) / 2;
            if (curveAt(mid) - (E - mid) / r < 0) lo = mid;
            else hi = mid;
        }
        const analyticU = (lo + hi) / 2;
        const analyticI = curveAt(analyticU);
        expect(analyticU).toBeCloseTo(11.0085, 3);
        expect(analyticI).toBeCloseTo(0.9915, 3);

        const rec = createRecordingCanvas({ width: W, height: H });
        drawBulbVIScene({
            ctx: rec.ctx,
            width: W,
            height: H,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 0
        });
        // 画布读数必须等于解析工作点; 旧版把 r 重复计入曲线得 (11.08 V, 0.915 A)。
        const expected = `工作点 (${analyticU.toFixed(2)} V, ${analyticI.toFixed(3)} A)`;
        expect(rec.texts).toContain(expected);
    });
});

describe('光控开关: 阈值线与曲线共用同一坐标域', () => {
    it('L_crit 虚线与 log 域映射一致, 且无负照度刻度', () => {
        const { params, result } = simulate('light-control-switch');
        const rec = createRecordingCanvas({ width: W, height: H });
        drawLightControlSwitchScene({
            ctx: rec.ctx,
            width: W,
            height: H,
            isDark: true,
            params,
            simulationResult: result,
            currentTime: 6
        });
        expect(rec.texts.some(t => /^-\d/.test(t))).toBe(false);

        const thrCall = rec.calls.find(c => c.name === 'fillText' && String(c.args[0]).startsWith('L_crit='));
        expect(thrCall).toBeDefined();
        const drawnY = Number(thrCall!.args[2]) + 2; // 文本画在 thrY2 - 2

        const chart = result.charts.x_t!;
        const xs = chart.points.map(p => p.x);
        const ys = chart.points.map(p => p.y);
        const domain = miniChartDomain({ xs, ys, logY: true })!;
        expect(domain.logY).toBe(true);
        const criticalLux = result.diagnostics.maxValues['criticalLux']!;
        const expectedY = miniChartY(domain, criticalLux, 50, 0.42 * H);
        expect(Math.abs(drawnY - expectedY)).toBeLessThan(1);
        // 10 lx 附近应落在图中部偏低处, 而不是贴底 (线性退化时的表现)
        expect(expectedY).toBeLessThan(50 + 0.42 * H - 10);
    });
});

describe('热敏/光敏电阻: 对数轴不出现负电阻刻度', () => {
    for (const [sceneId, draw] of [
        ['thermistor', drawThermistorScene],
        ['photoresistor', drawPhotoresistorScene]
    ] as const) {
        it(`${sceneId} 纵轴刻度全为正值`, () => {
            const { params, result } = simulate(sceneId);
            const rec = createRecordingCanvas({ width: W, height: H });
            draw({
                ctx: rec.ctx,
                width: W,
                height: H,
                isDark: true,
                params,
                simulationResult: result,
                currentTime: 0
            });
            expect(rec.texts.some(t => /^-\d/.test(t))).toBe(false);
        });
    }
});
