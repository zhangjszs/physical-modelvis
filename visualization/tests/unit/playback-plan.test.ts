import { afterEach, describe, expect, it, vi } from 'vitest';
import { solveProblem } from 'physics-core';
import { alpha_scatteringScene } from '../../src/scenes/scenes/modern/alpha-scattering';
import { water_diffractionScene } from '../../src/scenes/scenes/mechanics/water-diffraction';
import { mechanical_waveScene } from '../../src/scenes/scenes/mechanics/mechanical-wave';
import { collisionScene } from '../../src/scenes/scenes/mechanics/collision';
import { oil_filmScene } from '../../src/scenes/scenes/thermodynamics/oil-film';
import { orbitalScene } from '../../src/scenes/scenes/mechanics/orbital';
import { thermistorScene } from '../../src/scenes/scenes/electromagnetism/thermistor';
import { magnetic_fieldScene } from '../../src/scenes/scenes/electromagnetism/magnetic-field';
import { em_combinedScene } from '../../src/scenes/scenes/electromagnetism/em-combined';
import { mutual_inductanceScene } from '../../src/scenes/scenes/electromagnetism/mutual-inductance';
import { attachPlaybackPlan, getPlaybackPlan, resolvePlaybackPlan } from '../../src/scientific/playbackPlan';
import { resolveScenePlaybackMode } from '../../src/scientific/playbackRegistry';
import { planStepSeconds } from '../../src/scientific/playbackPlan';
import {
    createDeltaClampedClock,
    createPlaybackTimeline,
    MAX_PLAYBACK_FRAME_STEP_MS,
    MAX_PLAYBACK_HARD_STEP_MS
} from '../../src/scientific/playbackTimeline';
import { formatPlaybackClock, playbackTimeDecimals } from '../../src/utils/frameUtils';
import { ownsManagedPlayback, useSimulationStore } from '../../src/store/simulationStore';

const state = useSimulationStore.getState;
const defaults = (scene: { parameters: Array<{ name: string; default: number }> }) => {
    const params: Record<string, number> = {};
    for (const p of scene.parameters) params[p.name] = p.default;
    return params;
};

afterEach(() => {
    state().setScene('projectile');
    state().setAppMode('scenes');
    state().setPlaybackSpeed(1);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('播放计划：时长与采样的单一真源', () => {
    it('轨迹场景用引擎时间轴，首末采样与引擎一致', () => {
        const params = defaults(alpha_scatteringScene);
        const result = solveProblem(alpha_scatteringScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'alpha-scattering', parameters: params });
        expect(plan.kind).toBe('trajectory');
        expect(plan.playable).toBe(true);
        expect(plan.durationS).toBeCloseTo(params['duration']!, 10);
        expect(plan.sampleTimesS[0]).toBe(0);
        expect(plan.sampleTimesS.at(-1)).toBeCloseTo(params['duration']!, 10);
        // α 模型每条轨迹 21 点，时间轴按引擎采样时刻切分。
        expect(plan.sampleTimesS.length).toBe(21);
    });

    it('改「模拟时长」后计划时长同步，不再出现第二个总时长口径', () => {
        const params = { ...defaults(alpha_scatteringScene), duration: 10 };
        const result = solveProblem(alpha_scatteringScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'alpha-scattering', parameters: params });
        expect(plan.durationS).toBe(10);
        expect(plan.sampleTimesS.at(-1)).toBe(10);
        const sliderMax = plan.durationS;
        expect(sliderMax).toBe(plan.sampleTimesS.at(-1));
    });

    it('示意场景使用配置的演示时长，而不是引擎占位时间轴', () => {
        const params = defaults(water_diffractionScene);
        const result = solveProblem(water_diffractionScene.buildProblem(params));
        const total = result.trajectories[0]?.at(-1)?.t ?? 0;
        const plan = resolvePlaybackPlan(result, {
            currentScene: 'water-diffraction',
            parameters: params
        });
        expect(plan.kind).toBe('demo');
        expect(plan.durationS).toBe(params['duration']);
        // 引擎占位时间轴远长于演示时长，控件必须与该演示时长一致。
        expect(total).toBeGreaterThan(plan.durationS);
        expect(plan.sampleTimesS.at(-1)).toBe(plan.durationS);
    });

    it('碰撞场景把事件时刻并进时间轴', () => {
        const params = defaults(collisionScene);
        const result = solveProblem(collisionScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'collision', parameters: params });
        const event = result.diagnostics.maxValues['collisionTime'];
        expect(plan.kind).toBe('event');
        expect(event).toBeDefined();
        expect(plan.sampleTimesS).toContain(event);
    });

    it('负相位时间的轨迹从 0 起播，避免控件下限与轨迹起点冲突', () => {
        const params = defaults(mechanical_waveScene);
        const result = solveProblem(mechanical_waveScene.buildProblem(params));
        const firstEngineTime = Math.min(...result.trajectories.flat().map(point => point.t));
        expect(firstEngineTime).toBeLessThan(0);
        const plan = resolvePlaybackPlan(result, { currentScene: 'mechanical-wave', parameters: params });
        expect(plan.playable).toBe(true);
        expect(plan.sampleTimesS[0]).toBe(0);
        expect(plan.sampleTimesS.at(-1)).toBeCloseTo(params['duration']!, 6);
    });

    it('静态示意场景不提供播放', () => {
        const params = defaults(oil_filmScene);
        const result = solveProblem(oil_filmScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'oil-film', parameters: params });
        expect(plan.kind).toBe('static');
        expect(plan.playable).toBe(false);
        expect(plan.sampleTimesS).toHaveLength(0);
    });

    it('计划按结果身份写入元数据，不会被另一个结果误读', () => {
        const params = defaults(alpha_scatteringScene);
        const first = solveProblem(alpha_scatteringScene.buildProblem(params));
        const second = solveProblem(alpha_scatteringScene.buildProblem(params));
        const plan = attachPlaybackPlan(
            first,
            resolvePlaybackPlan(first, { currentScene: 'alpha-scattering', parameters: params })
        );
        expect(getPlaybackPlan(first)).toBe(plan);
        expect(getPlaybackPlan(second)).toBeUndefined();
    });
});

describe('时间轴口径: 物理轴与教学演示轴显式区分', () => {
    it('α 散射的 t 是示意径迹播放时刻 → demonstration, 不冒充物理时间', () => {
        const params = defaults(alpha_scatteringScene);
        const result = solveProblem(alpha_scatteringScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'alpha-scattering', parameters: params });
        // 引擎按 duration 生成示意径迹的播放时刻, 不是 α 粒子实际飞行时间。
        expect(plan.axisKind).toBe('demonstration');
        expect(plan.axisNote).toContain('教学演示轴');
        expect(plan.axisNote).toContain('示意径迹');
        expect(plan.axisNote).toContain('α 粒子实际飞行时间');
        // 读数与分母仍用演示秒: 分母即 plan.durationS, 与滑块上限一致。
        expect(plan.axisNote).toContain(plan.durationS.toFixed(2));
        expect(plan.sampleTimesS.at(-1)).toBeCloseTo(plan.durationS, 10);
        expect(formatPlaybackClock(plan.durationS, plan.durationS)).toBe(
            `t = ${plan.durationS.toFixed(2)} / ${plan.durationS.toFixed(2)} s`
        );
    });

    it('长物理时长给出人读换算 (卫星轨道 120 min → 7200 s ≈ 2 h)', () => {
        const params = defaults(orbitalScene);
        const result = solveProblem(orbitalScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'orbital', parameters: params });
        expect(plan.durationS).toBeCloseTo(7200, 6);
        expect(plan.axisKind).toBe('physical');
        expect(plan.axisNote).toContain('h');
    });

    it('水波这类引擎占位轴 → demonstration, 明确不对应物理时刻', () => {
        const params = defaults(water_diffractionScene);
        const result = solveProblem(water_diffractionScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'water-diffraction', parameters: params });
        expect(plan.axisKind).toBe('demonstration');
        expect(plan.axisNote).toContain('教学演示轴');
        expect(plan.axisNote).toContain('参数');
    });

    it('静态示意 → none, 并说明画面随参数更新', () => {
        const params = defaults(oil_filmScene);
        const result = solveProblem(oil_filmScene.buildProblem(params));
        const plan = resolvePlaybackPlan(result, { currentScene: 'oil-film', parameters: params });
        expect(plan.axisKind).toBe('none');
        expect(plan.axisNote).toContain('静态示意');
    });
});

describe('播放策略注册表 A–E 分类', () => {
    const flags = { pendulum: true, collision: true, projectile: true };
    const plan = (scene: string, params: Record<string, number>) => {
        const sceneConfig = { 'alpha-scattering': alpha_scatteringScene }[scene];
        const result = solveProblem(sceneConfig!.buildProblem(params));
        return { result, plan: resolvePlaybackPlan(result, { currentScene: scene, parameters: params }) };
    };

    it('有轨迹的场景走通用托管，专用场景按回退开关选择', () => {
        const { plan: alphaPlan } = plan('alpha-scattering', defaults(alpha_scatteringScene));
        expect(resolveScenePlaybackMode('alpha-scattering', 'alpha-scattering', alphaPlan, flags)).toBe('generic');
        expect(resolveScenePlaybackMode('projectile', 'projectile', alphaPlan, flags)).toBe('projectile');
        expect(resolveScenePlaybackMode('projectile', 'projectile', alphaPlan, { ...flags, projectile: false })).toBe(
            'legacy'
        );
        expect(
            resolveScenePlaybackMode('simple-pendulum', 'simple-pendulum', alphaPlan, { ...flags, pendulum: false })
        ).toBe('legacy');
    });

    it('不可播放的结果判为 disabled', () => {
        expect(resolveScenePlaybackMode('oil-film', 'oil-film', undefined, flags)).toBe('disabled');
    });
});

describe('时钟与读数格式', () => {
    it('长任务后的单帧推进被硬上限钳制，跳过的内容不追补', () => {
        let now = 0;
        const clock = createDeltaClampedClock({
            nowMs: () => now,
            request: () => 1,
            cancel: () => {}
        });
        expect(clock.nowMs()).toBe(0);
        // 首帧 600 ms 长任务: 上限 max(50, 4×0) = 50，只结算 50 ms。
        now = 600;
        expect(clock.nowMs()).toBe(MAX_PLAYBACK_FRAME_STEP_MS);
        // 连续长间隔时 4× 自适应会想放大到 200 ms，被 100 ms 硬上限挡住。
        expect(MAX_PLAYBACK_HARD_STEP_MS).toBeLessThanOrEqual(100);
        now = 1200;
        expect(clock.nowMs()).toBe(MAX_PLAYBACK_FRAME_STEP_MS + MAX_PLAYBACK_HARD_STEP_MS);
        // 正常帧间隔原样通过。
        now = 1216;
        expect(clock.nowMs()).toBe(MAX_PLAYBACK_FRAME_STEP_MS + MAX_PLAYBACK_HARD_STEP_MS + 16);
    });

    it('持续低帧率不跳内容，按硬上限明确慢放', () => {
        let now = 0;
        const clock = createDeltaClampedClock({ nowMs: () => now, request: () => 1, cancel: () => {} });
        expect(clock.nowMs()).toBe(0);
        // 5 FPS 设备 (200 ms/帧): 每帧最多结算 100 ms，播放轴走真实时间的一半，
        // 即「明确慢放」而不是跳帧 —— 内容不丢，速率可预期。
        now = 200;
        expect(clock.nowMs()).toBe(MAX_PLAYBACK_FRAME_STEP_MS);
        let previous = MAX_PLAYBACK_FRAME_STEP_MS;
        for (let frame = 2; frame <= 5; frame++) {
            now = frame * 200;
            const advanced = clock.nowMs();
            expect(advanced - previous).toBe(MAX_PLAYBACK_HARD_STEP_MS);
            previous = advanced;
        }
        // 200 ms × 5 帧真实时间 1000 ms，播放轴只推进 450 ms。
        expect(previous).toBe(450);
        expect(previous).toBeLessThan(1000);
    });

    it('时间轴在钳制时钟下按上限推进', () => {
        let now = 0;
        let pending: (() => void) | null = null;
        const timeline = createPlaybackTimeline(
            createDeltaClampedClock({
                nowMs: () => now,
                request: callback => {
                    pending = callback;
                    return 1;
                },
                cancel: () => {
                    pending = null;
                }
            })
        );
        expect(timeline.loadRun(1, [0, 1, 2])).toBe(true);
        timeline.play();
        now = 600;
        pending!();
        expect(timeline.view.getSnapshot()?.timeS).toBeCloseTo(0.05, 10);
    });

    it('读数格式统一为 t = 当前 / 总长 s', () => {
        expect(formatPlaybackClock(2.5, 5)).toBe('t = 2.50 / 5.00 s');
        expect(formatPlaybackClock(10, 10)).toBe('t = 10.00 / 10.00 s');
        expect(formatPlaybackClock(0, 3.0212477109261133)).toBe('t = 0.00 / 3.02 s');
        expect(formatPlaybackClock(0, null)).toBe('t = —');
        expect(formatPlaybackClock(0, 0)).toBe('t = —');
        // 越界读数夹在时间轴内，不显示超出总长的时刻。
        expect(formatPlaybackClock(9, 5)).toBe('t = 5.00 / 5.00 s');
    });

    it('亚毫秒时间轴按总时长加深精度，单步不会显示成 0', () => {
        // 旧格式固定两位小数: 0.3 s / 1001 点的单步 3e-4 s 读作「0.00」,
        // 电磁复合场 (0.1 s) 与互感 (0.2 s) 同样被判成「单步 0」。
        expect(formatPlaybackClock(3e-4, 0.3)).toBe('t = 0.0003 / 0.3000 s');
        expect(formatPlaybackClock(1e-4, 0.1)).toBe('t = 0.0001 / 0.1000 s');
        expect(formatPlaybackClock(2e-4, 0.2)).toBe('t = 0.0002 / 0.2000 s');
        // 正常尺度仍保持两位，不引入无意义的长尾。
        expect(formatPlaybackClock(2.5, 5)).toBe('t = 2.50 / 5.00 s');
    });
});

describe('亚毫秒采样场景的单步真实推进', () => {
    const cases = [
        { name: 'magnetic-field', scene: magnetic_fieldScene },
        { name: 'em-combined', scene: em_combinedScene },
        { name: 'mutual-inductance', scene: mutual_inductanceScene }
    ];

    for (const { name, scene } of cases) {
        it(`${name}: 单步落在播放计划的下一个采样时刻，读数不为 0`, () => {
            const params = defaults(scene);
            state().setScene(name);
            state().applyPreset(params);
            const result = solveProblem(scene.buildProblem(params));
            state().setSimulationResult(result);
            const plan = state().playbackPlan!;
            expect(plan.capabilities.supportsStep).toBe(true);
            const stepS = planStepSeconds(plan);
            expect(stepS).toBeGreaterThan(0);
            expect(stepS).toBeLessThan(1e-3);

            state().setCurrentTime(0);
            state().stepForward();
            const after = state().currentTime;
            expect(after).toBeGreaterThan(0);
            expect(after).toBeCloseTo(plan.sampleTimesS[1]!, 12);
            const clock = formatPlaybackClock(after, plan.durationS);
            expect(clock).toContain(after.toFixed(playbackTimeDecimals(plan.durationS)));
            expect(clock).not.toContain('t = 0.000 / ');
        });
    }
});

describe('store 接入播放计划', () => {
    it('α 散射进入托管时间轴，时长与控件一致', () => {
        state().setScene('alpha-scattering');
        const params = defaults(alpha_scatteringScene);
        state().applyPreset(params);
        const result = solveProblem(alpha_scatteringScene.buildProblem(params));
        state().setSimulationResult(result);
        expect(ownsManagedPlayback(result)).toBe(true);
        const plan = state().playbackPlan;
        expect(plan?.durationS).toBeCloseTo(params['duration']!, 10);
        state().setCurrentTime(1.5);
        expect(state().currentTime).toBeCloseTo(1.5, 10);
        state().setCurrentTime(999);
        expect(state().currentTime).toBeCloseTo(plan!.durationS, 10);
    });

    it('静态示意场景拒绝播放，时间停在起点', () => {
        state().setScene('oil-film');
        const params = defaults(oil_filmScene);
        const result = solveProblem(oil_filmScene.buildProblem(params));
        state().setSimulationResult(result);
        expect(state().playbackPlan?.playable).toBe(false);
        state().play();
        expect(state().isPlaying).toBe(false);
        state().setCurrentTime(3);
        expect(state().currentTime).toBe(0);
    });

    it('静态示意场景的能力声明全部关闭, 单步不再"看起来能点但没有反应"', () => {
        state().setScene('oil-film');
        const result = solveProblem(oil_filmScene.buildProblem(defaults(oil_filmScene)));
        state().setSimulationResult(result);
        const caps = state().playbackPlan!.capabilities;
        expect(caps.supportsPlayback).toBe(false);
        expect(caps.supportsPause).toBe(false);
        expect(caps.supportsStep).toBe(false);
        expect(caps.supportsTimeline).toBe(false);
        expect(caps.supportsReset).toBe(false);
        state().stepForward();
        expect(state().currentTime).toBe(0);
    });
});

describe('单步推进: 一个定义明确的步长 (50 个"单步无效"场景的根因)', () => {
    it('教学演示轴场景: 单步推进一个演示采样, 不再是 0 → 0', () => {
        state().setScene('thermistor');
        const params = defaults(thermistorScene);
        state().applyPreset(params);
        state().setSimulationResult(solveProblem(thermistorScene.buildProblem(params)));
        const plan = state().playbackPlan!;
        expect(plan.kind).toBe('demo');
        expect(plan.capabilities.supportsStep).toBe(true);
        const step = planStepSeconds(plan);
        expect(step).toBeGreaterThan(0);
        const t0 = state().currentTime;
        state().stepForward();
        expect(state().currentTime).toBeCloseTo(t0 + step, 10);
        state().stepForward();
        expect(state().currentTime).toBeCloseTo(t0 + 2 * step, 10);
        state().stepBackward();
        expect(state().currentTime).toBeCloseTo(t0 + step, 10);
    });

    it('动态场景: 单步等于一个引擎采样间隔, 且不越过时间轴末点', () => {
        state().setScene('alpha-scattering');
        const params = defaults(alpha_scatteringScene);
        state().applyPreset(params);
        state().setSimulationResult(solveProblem(alpha_scatteringScene.buildProblem(params)));
        const plan = state().playbackPlan!;
        const step = planStepSeconds(plan);
        state().stepForward();
        expect(state().currentTime).toBeCloseTo(plan.sampleTimesS[1]!, 10);
        // 连点到底: 停在末点, 不越界也不回零
        for (let i = 0; i < plan.sampleTimesS.length + 5; i++) state().stepForward();
        expect(state().currentTime).toBeCloseTo(plan.durationS, 10);
        expect(step).toBeGreaterThan(0);
    });

    it('播放中单步先暂停, 保持暂停后状态稳定', () => {
        state().setScene('alpha-scattering');
        const params = defaults(alpha_scatteringScene);
        state().setSimulationResult(solveProblem(alpha_scatteringScene.buildProblem(params)));
        state().play();
        expect(state().isPlaying).toBe(true);
        state().stepForward();
        expect(state().isPlaying).toBe(false);
    });
});
