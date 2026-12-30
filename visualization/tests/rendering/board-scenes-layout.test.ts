import { beforeAll, describe, expect, it } from 'vitest';
import type { SimulationResult } from 'physics-core';
import type { SceneConfig } from '../../src/types/visualization';
import { loadAllScenes } from '../../src/scenes/sceneRegistry';
import { runSceneSimulation } from '../../src/adapters/physicsCoreAdapter';
import {
    drawCollisionScene,
    drawFreeFallScene,
    drawProjectileScene,
    drawSpringScene
} from '../../src/rendering/chapter1Scenes';
import { drawSimplePendulumScene } from '../../src/rendering/chapter7Scenes';
import { drawCircularMotionScene } from '../../src/rendering/circularMotionScenes';
import { drawMagneticFieldScene } from '../../src/rendering/chargedParticleScenes';
import {
    drawHologramScene,
    drawInterferenceScene,
    drawSingleSlitScene,
    drawWaterDiffractionScene
} from '../../src/rendering/waveOptScenes';
import { drawEmInductionScene } from '../../src/rendering/emInductionScenes';
import { drawBohrScene } from '../../src/rendering/atomicModelScenes';
import { drawElectronDiffractionScene } from '../../src/rendering/waveParticleDualityScenes';
import { drawAlphaScatteringScene } from '../../src/rendering/nuclearScenes';
import { createRecordingCanvas } from '../utils/canvasMock';

interface SceneCase {
    id: string;
    name: string;
    titleToken: string;
    formulaToken: string;
    draw: (
        ctx: CanvasRenderingContext2D,
        result: SimulationResult | null,
        params: Record<string, number>,
        width: number,
        height: number,
        isDark: boolean,
        currentTime: number
    ) => void;
}

const CASES: SceneCase[] = [
    {
        id: 'projectile',
        name: '平抛与斜抛',
        titleToken: '抛体运动',
        formulaToken: 'v₀cosθ',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawProjectileScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'free-fall',
        name: '自由落体',
        titleToken: '自由落体运动',
        formulaToken: '½gt²',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawFreeFallScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'simple-pendulum',
        name: '单摆',
        titleToken: '单摆',
        formulaToken: '2π√(L/g)',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawSimplePendulumScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'spring',
        name: '弹簧振子',
        titleToken: '弹簧振子',
        formulaToken: 'A·cos(ωt)',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawSpringScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'collision',
        name: '弹性与非弹性碰撞',
        titleToken: '一维碰撞',
        formulaToken: 'm₁v₁ + m₂v₂',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawCollisionScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'circular-motion',
        name: '匀速圆周运动',
        titleToken: '匀速圆周运动',
        formulaToken: 'v = ωr',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawCircularMotionScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'magnetic-field',
        name: '带电粒子在磁场中的运动',
        titleToken: '带电粒子在匀强磁场',
        formulaToken: 'R = mv/(qB)',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawMagneticFieldScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'interference',
        name: '双缝干涉',
        titleToken: '杨氏双缝干涉',
        formulaToken: 'Δy = λL/d',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawInterferenceScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'single-slit',
        name: '单缝衍射',
        titleToken: '单缝衍射',
        formulaToken: 'sinβ/β',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawSingleSlitScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'water-diffraction',
        name: '水波衍射',
        titleToken: '水波衍射',
        formulaToken: 'sinθ ≈ λ/a',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawWaterDiffractionScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'hologram',
        name: '全息照相',
        titleToken: '全息照相',
        formulaToken: '2AᵣAₒcos',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawHologramScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'em-induction',
        name: '电磁感应',
        titleToken: '电磁感应',
        formulaToken: 'ε = −N·dΦ/dt',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawEmInductionScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'bohr',
        name: '玻尔氢原子模型',
        titleToken: '玻尔氢原子模型',
        formulaToken: 'Eₙ = E₁/n²',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawBohrScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'electron-diffraction',
        name: '电子衍射',
        titleToken: '电子衍射',
        formulaToken: 'λ = h/√(2meV)',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawElectronDiffractionScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    },
    {
        id: 'alpha-scattering',
        name: 'α 粒子散射',
        titleToken: 'α 粒子卢瑟福散射',
        formulaToken: 'θ = 2·arctan(k/b)',
        draw: (ctx, simulationResult, params, width, height, isDark, currentTime) =>
            drawAlphaScatteringScene({ ctx, width, height, isDark, params, simulationResult, currentTime })
    }
];

const CANVASES = [
    { viewport: '320×640', width: 298, height: 413 },
    { viewport: '390×844', width: 368, height: 413 },
    { viewport: '768×1024', width: 746, height: 413 },
    { viewport: '1366×768', width: 246, height: 413 },
    { viewport: '1440×900', width: 826, height: 413 },
    { viewport: '1920×1080', width: 1306, height: 480 }
] as const;

let scenes: SceneConfig[] = [];
const results = new Map<string, SimulationResult | null>();

beforeAll(async () => {
    scenes = await loadAllScenes();
    for (const testCase of CASES) {
        const scene = scenes.find(s => s.id === testCase.id);
        expect(scene, `场景 ${testCase.id} 未注册`).toBeTruthy();
        const defaults = Object.fromEntries(scene!.parameters.map(p => [p.name, p.default]));
        results.set(testCase.id, runSceneSimulation(scene!, defaults).result);
    }
});

function textBounds(rec: ReturnType<typeof createRecordingCanvas>) {
    let align: CanvasTextAlign = 'left';
    let baseline: CanvasTextBaseline = 'alphabetic';
    let fontSize = 12;
    const boxes: Array<{ text: string; left: number; right: number; top: number; bottom: number }> = [];
    for (const call of rec.calls) {
        if (call.name === 'set textAlign') align = call.args[0] as CanvasTextAlign;
        else if (call.name === 'set textBaseline') baseline = call.args[0] as CanvasTextBaseline;
        else if (call.name === 'set font') {
            const match = String(call.args[0]).match(/(\d+(?:\.\d+)?)px/);
            if (match) fontSize = Number(match[1]);
        } else if (call.name === 'fillText' || call.name === 'strokeText') {
            const [text, x, y, maxWidth] = call.args as [string, number, number, number | undefined];
            const width = Math.min(text.length * 6, typeof maxWidth === 'number' ? maxWidth : Number.POSITIVE_INFINITY);
            const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
            const top = baseline === 'top' ? y : baseline === 'middle' ? y - fontSize / 2 : y - fontSize;
            boxes.push({ text, left, right: left + width, top, bottom: top + fontSize });
        }
    }
    return boxes;
}

describe('15 个精修场景的统一板书版面', () => {
    describe.each(CASES)('$name（$id）', testCase => {
        it.each(CANVASES)('$viewport · 深色：标题/公式/绘制区完整且文字不越界', ({ width, height }) => {
            const result = results.get(testCase.id) ?? null;
            const scene = scenes.find(s => s.id === testCase.id)!;
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const lastT = result?.trajectories?.[0]?.at(-1)?.t ?? 0;
            const currentTime = lastT * 0.42;
            const rec = createRecordingCanvas({ width, height });
            testCase.draw(rec.ctx, result, params, width, height, true, currentTime);

            expect(rec.texts.length).toBeGreaterThan(5);
            const joined = rec.texts.join('|');
            expect(joined).toContain(testCase.titleToken);
            expect(joined).toContain(testCase.formulaToken);

            const boxes = textBounds(rec);
            expect(boxes.length).toBeGreaterThan(5);
            for (const box of boxes) {
                expect(box.left, box.text).toBeGreaterThanOrEqual(-2);
                expect(box.right, box.text).toBeLessThanOrEqual(width + 2);
                expect(box.top, box.text).toBeGreaterThanOrEqual(-2);
                expect(box.bottom, box.text).toBeLessThanOrEqual(height + 2);
            }
            // 公式与结论位于版面下部，而不是所有内容都挤在上半画布。
            expect(Math.max(...boxes.map(b => b.bottom))).toBeGreaterThan(height * 0.55);
        });

        it.each(['dark', 'light'] as const)('1920×1080 · %s 主题可正常绘制', theme => {
            const result = results.get(testCase.id) ?? null;
            const scene = scenes.find(s => s.id === testCase.id)!;
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const rec = createRecordingCanvas({ width: 1306, height: 480 });
            testCase.draw(rec.ctx, result, params, 1306, 480, theme === 'dark', 1);
            expect(rec.texts.length).toBeGreaterThan(5);
            expect(rec.filter('fillText').length).toBeGreaterThan(5);
        });

        it('无引擎结果时仍画出板书骨架，且公式/结论不消失', () => {
            const scene = scenes.find(s => s.id === testCase.id)!;
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const rec = createRecordingCanvas({ width: 826, height: 413 });
            testCase.draw(rec.ctx, null, params, 826, 413, true, 0);
            const joined = rec.texts.join('|');
            expect(joined).toContain(testCase.titleToken);
            expect(joined).toContain(testCase.formulaToken);
        });
    });
});

describe('α 散射：板书公式与引擎读数一致（第二阶段 P2 回归）', () => {
    it('板书公式 k = 2Ze²/(4πε₀·5Eₖ) 的系数代回后等于同屏引擎 k 读数', () => {
        const scene = scenes.find(s => s.id === 'alpha-scattering');
        expect(scene, '场景 alpha-scattering 未注册').toBeTruthy();
        // 覆盖两组参数，防止公式只对默认值巧合成立
        for (const params of [
            { alphaEnergy: 5, targetZ: 79 },
            { alphaEnergy: 10, targetZ: 13 }
        ]) {
            const { result, error } = runSceneSimulation(scene!, { ...params, duration: 5 });
            expect(error).toBeNull();
            const engineK = result!.diagnostics.maxValues.k!;
            expect(Number.isFinite(engineK)).toBe(true);

            const rec = createRecordingCanvas({ width: 826, height: 413 });
            drawAlphaScatteringScene({
                ctx: rec.ctx,
                width: 826,
                height: 413,
                isDark: true,
                params,
                simulationResult: result,
                currentTime: 0
            });

            const formula = rec.texts.find(text => text.includes('k = 2Ze²'));
            expect(formula, '板书应画出碰撞参数 k 的公式').toBeTruthy();
            // 系数从板书原文解析，避免测试另存一份常量而与画面脱钩
            const coeff = Number(formula!.match(/4πε₀·(\d+(?:\.\d+)?)Eₖ/)?.[1]);
            expect(coeff).toBeGreaterThan(0);
            // 板书公式独立复算（e²/4πε₀ = 1.44 MeV·fm）必须等于引擎读数
            expect((2 * params.targetZ * 1.44) / (coeff * params.alphaEnergy)).toBeCloseTo(engineK, 6);
            // 公式行代入的数值与同屏读数条显示同一个引擎 k
            const substituted = Number(formula!.match(/=\s*([\d.]+)\s*fm/)?.[1]);
            expect(substituted).toBeCloseTo(engineK, 2);
            expect(rec.texts).toContain(`${engineK.toFixed(2)} fm`);
        }
    });
});
