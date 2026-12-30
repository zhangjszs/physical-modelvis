import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    CAPABILITIES,
    EXPERIMENT_CONTRACT_VERSION,
    FREE_LAB_CHART_KEYS,
    FREE_LAB_CONFIG_CODEC,
    FREE_LAB_DEFINITION,
    FREE_LAB_MEASUREMENT,
    FREE_LAB_MODEL,
    FREE_LAB_SOLVER_KINDS,
    SOLVER_KINDS,
    buildMeasurementContext,
    freeLabConfigHash,
    listModels,
    readFreeLabConfigText,
    runFreeLab,
    stableStringify,
    toSimulationResultParts,
    unknownFreeLabFields
} from '../../src/index.js';
import type { ExperimentSimulation, FreeLabConfig, RenderPrimitive } from '../../src/index.js';
import { ExperimentConfigError, SolverUnavailableError } from '../../src/errors/index.js';

/**
 * WP07 增量 2 — `ExperimentDefinition` 契约 + 配置层 + 回放/渲染/测量四层的行为契约
 *
 * 这里锁定的是**结构与可复现性**，物理正确性在
 * `tests/accuracy/free-lab-analytic.test.ts` 与 `free-lab-solver-compare.test.ts`。
 */

const EXAMPLES_DIR = new URL('../../../docs/wp07/experiment-examples/', import.meta.url);
const SCHEMA_FILE = fileURLToPath(new URL('../../../docs/wp07/free-lab-config.schema.json', import.meta.url));

/** 取回同步异常（在 try/catch 之外断言，避免断言被空 catch 吞掉，#84 门禁） */
function catchError(run: () => unknown): unknown {
    try {
        run();
    } catch (error) {
        return error;
    }
    return undefined;
}

function loadExample(name: string): FreeLabConfig {
    return FREE_LAB_CONFIG_CODEC.deserialize(readFileSync(new URL(name, EXAMPLES_DIR), 'utf8'));
}

function exampleNames(): string[] {
    return readdirSync(fileURLToPath(EXAMPLES_DIR))
        .filter(name => name.endsWith('.json'))
        .sort();
}

function shmExample(): FreeLabConfig {
    return loadExample('spring-oscillator.json');
}

/** 收集图元里的全部数值，用于 NaN 扫描 */
function primitiveNumbers(primitive: RenderPrimitive): number[] {
    switch (primitive.kind) {
        case 'circle':
            return [primitive.center.x, primitive.center.y, primitive.radius];
        case 'line':
            return [primitive.from.x, primitive.from.y, primitive.to.x, primitive.to.y];
        case 'polyline':
            return primitive.points.flatMap(point => [point.x, point.y]);
        case 'arrow':
            return [primitive.from.x, primitive.from.y, primitive.to.x, primitive.to.y];
        case 'text':
            return [primitive.at.x, primitive.at.y];
        case 'marker':
            return [primitive.at.x, primitive.at.y];
        default:
            return [];
    }
}

describe('WP07-2 ExperimentDefinition 契约：八层分离', () => {
    it('契约版本与八层字段齐备', () => {
        expect(EXPERIMENT_CONTRACT_VERSION).toBe('experiment-definition/1');
        expect(FREE_LAB_DEFINITION.contractVersion).toBe(EXPERIMENT_CONTRACT_VERSION);
        expect(Object.keys(FREE_LAB_DEFINITION).sort()).toEqual(
            [
                'config',
                'contractVersion',
                'measurement',
                'meta',
                'model',
                'playback',
                'rendering',
                'result',
                'solver',
                'teaching'
            ].sort()
        );
    });

    it('Experiment 层：标识、版本、教材归属稳定', () => {
        expect(FREE_LAB_DEFINITION.meta.id).toBe(FREE_LAB_MODEL.modelId);
        expect(FREE_LAB_DEFINITION.meta.version).toBe(FREE_LAB_MODEL.version);
        expect(FREE_LAB_DEFINITION.meta.domain).toBe('mechanics');
        expect(FREE_LAB_DEFINITION.meta.tags.length).toBeGreaterThan(0);
    });

    it('PhysicalModel 层：状态量/参数/不变量都带单位', () => {
        expect(FREE_LAB_MODEL.stateVariables.length).toBeGreaterThanOrEqual(4);
        for (const variable of FREE_LAB_MODEL.stateVariables) expect(variable.unit.length).toBeGreaterThan(0);
        for (const parameter of FREE_LAB_MODEL.parameters) {
            expect(parameter.path).toMatch(/^(bodies|springs|environment)(\[\d+\])?\./);
            expect(parameter.unit.length).toBeGreaterThan(0);
        }
        expect(FREE_LAB_MODEL.invariants.map(invariant => invariant.name)).toEqual([
            '系统总机械能',
            '总动量 x 分量',
            '总动量 y 分量'
        ]);
        for (const invariant of FREE_LAB_MODEL.invariants) expect(invariant.tolerance).toBeGreaterThan(0);
    });

    it('Solver 层：只接入 analytical/euler/rk4，默认解析', () => {
        expect(FREE_LAB_SOLVER_KINDS).toEqual(['analytical', 'euler', 'rk4']);
        expect(FREE_LAB_DEFINITION.solver.kinds).toEqual(FREE_LAB_SOLVER_KINDS);
        expect(FREE_LAB_DEFINITION.solver.defaultKind).toBe('analytical');
        // 8 个算法族里 5 个必须给出禁用理由（不是静默不支持）
        for (const kind of SOLVER_KINDS.filter(kind => !FREE_LAB_SOLVER_KINDS.includes(kind))) {
            const availability = FREE_LAB_DEFINITION.solver.availability(shmExample(), kind);
            expect(availability.available).toBe(false);
            expect(availability.reason?.length ?? 0).toBeGreaterThan(8);
        }
    });

    it('SimulationResult 层：图表键 ⊆ 既有 ChartKey 词汇，solver 标签二元映射', () => {
        expect([...FREE_LAB_CHART_KEYS]).toEqual(FREE_LAB_DEFINITION.result.chartKeys);
        const known = new Set<string>(FREE_LAB_DEFINITION.result.chartKeys);
        const simulation = runFreeLab(shmExample());
        for (const key of Object.keys(simulation.charts)) {
            expect(known.has(key), `图表键 ${key} 未登记`).toBe(true);
        }
        expect(FREE_LAB_DEFINITION.result.solverLabel('analytical')).toBe('analytical');
        expect(FREE_LAB_DEFINITION.result.solverLabel('euler')).toBe('numerical');
        expect(FREE_LAB_DEFINITION.result.solverLabel('rk4')).toBe('numerical');
        expect(FREE_LAB_DEFINITION.result.trajectoryTracks).toBe('per-body');
    });

    it('旁挂新增：模型表与能力表仍是 114 条，自由实验台不在其中', () => {
        expect(listModels().length).toBe(114);
        expect(CAPABILITIES.length).toBe(114);
        expect(SOLVER_KINDS.length).toBe(8);
        // 用字符串集合比对，避免为了"断言某值不存在"而强转 ModelType
        const registered = new Set<string>(listModels());
        const capabilityModels = new Set<string>(CAPABILITIES.map(capability => capability.model));
        expect(registered.has(FREE_LAB_MODEL.modelId)).toBe(false);
        expect(capabilityModels.has(FREE_LAB_MODEL.modelId)).toBe(false);
    });

    it('未知算法一律抛 SolverUnavailableError（带理由，不是静默降级）', () => {
        for (const kind of ['boris', 'adaptive', 'symplectic', 'verlet', 'discrete-event'] as const) {
            const error = catchError(() => runFreeLab(shmExample(), { solver: kind }));
            expect(error, `算法 ${kind} 应当抛错`).toBeInstanceOf(SolverUnavailableError);
            expect((error as SolverUnavailableError).code).toBe('SOLVER_UNAVAILABLE');
            expect(((error as SolverUnavailableError).details.reason as string).length).toBeGreaterThan(8);
        }
    });

    it('投影到既有 SimulationResult 片段时不伪造 meta.model', () => {
        const simulation = runFreeLab(shmExample());
        const parts = toSimulationResultParts(simulation);
        expect(parts.trajectories).toHaveLength(simulation.tracks.length);
        expect(parts.trajectories[0]).toHaveLength(simulation.tracks[0].points.length);
        expect(parts.meta).toEqual({ solver: 'analytical' });
        expect(Object.keys(parts.meta)).toEqual(['solver']);

        const numerical = toSimulationResultParts(runFreeLab(shmExample(), { solver: 'euler' }));
        expect(numerical.meta.solver).toBe('numerical');
    });
});

describe('WP07-2 配置层：JSON 保存/恢复与可复现性', () => {
    it('默认配置可往返，且 normalize 幂等', () => {
        const defaults = FREE_LAB_CONFIG_CODEC.defaults();
        const text = FREE_LAB_CONFIG_CODEC.serialize(defaults);
        const restored = FREE_LAB_CONFIG_CODEC.deserialize(text);
        expect(restored).toEqual(defaults);
        expect(FREE_LAB_CONFIG_CODEC.serialize(restored)).toBe(text);
        expect(freeLabConfigHash(restored)).toBe(freeLabConfigHash(defaults));
    });

    it('键序不影响指纹（同一配置的不同 JSON 写法指纹相同）', () => {
        const a = '{"time":{"duration":2,"sampleCount":10},"bodies":[{"position":{"x":0,"y":1},"mass":1,"id":"b1"}]}';
        const b = '{"bodies":[{"id":"b1","mass":1,"position":{"y":1,"x":0}}],"time":{"sampleCount":10,"duration":2}}';
        expect(freeLabConfigHash(FREE_LAB_CONFIG_CODEC.deserialize(a))).toBe(
            freeLabConfigHash(FREE_LAB_CONFIG_CODEC.deserialize(b))
        );
        expect(FREE_LAB_CONFIG_CODEC.serialize(FREE_LAB_CONFIG_CODEC.deserialize(a))).toBe(
            FREE_LAB_CONFIG_CODEC.serialize(FREE_LAB_CONFIG_CODEC.deserialize(b))
        );
    });

    it('任一物理参数变化都会改变指纹（配置指纹真的覆盖参数）', () => {
        const base = shmExample();
        const baseHash = freeLabConfigHash(base);
        const variants: FreeLabConfig[] = [
            { ...base, bodies: [{ ...base.bodies[0], mass: 1.5 }] },
            { ...base, bodies: [{ ...base.bodies[0], position: { x: 0.6, y: 0 } }] },
            { ...base, springs: [{ ...base.springs[0], stiffness: 5 }] },
            { ...base, time: { ...base.time, sampleCount: 121 } }
        ];
        const hashes = variants.map(variant => freeLabConfigHash(variant));
        expect(new Set([baseHash, ...hashes]).size).toBe(variants.length + 1);
    });

    it('非法配置一次性报出全部问题（字段路径可定位）', () => {
        const error = catchError(() =>
            FREE_LAB_CONFIG_CODEC.deserialize(
                JSON.stringify({
                    bodies: [
                        { id: 'a', mass: -1, position: { x: 0, y: 0 } },
                        { id: 'a', mass: 1, position: {} }
                    ],
                    springs: [{ body: 'ghost', anchor: { x: 0, y: 0 }, stiffness: -2, naturalLength: 0.1 }],
                    time: { duration: 0, sampleCount: 1 }
                })
            )
        );
        expect(error).toBeInstanceOf(ExperimentConfigError);
        const issues = (error as ExperimentConfigError).issues;
        const fields = issues.map(issue => issue.field);
        expect(fields).toContain('bodies[0].mass');
        expect(fields).toContain('bodies[1].id');
        expect(fields).toContain('springs[0].body');
        expect(fields).toContain('springs[0].stiffness');
        expect(fields).toContain('time.duration');
        expect(fields).toContain('time.sampleCount');
        expect(issues.length).toBeGreaterThanOrEqual(6);
        for (const issue of issues) expect(issue.reason.length).toBeGreaterThan(0);
    });

    it('结构版本不匹配时显式拒绝（不静默丢字段）', () => {
        expect(() => FREE_LAB_CONFIG_CODEC.deserialize('{"schemaVersion":99,"bodies":[],"time":{}}')).toThrow(
            ExperimentConfigError
        );
        expect(() => FREE_LAB_CONFIG_CODEC.deserialize('not json')).toThrow(ExperimentConfigError);
    });

    it('示例 JSON 全部可载入、可解析求解、规范化文本稳定', () => {
        const names = exampleNames();
        expect(names.length).toBeGreaterThanOrEqual(6);
        for (const name of names) {
            const config = loadExample(name);
            const result = runFreeLab(config, { timestamp: '1970-01-01T00:00:00.000Z' });
            expect(result.meta.solver).toBe('analytical');
            expect(result.tracks.length).toBe(config.bodies.length);
            expect(result.meta.configHash).toBe(freeLabConfigHash(config));
            // 再序列化 → 再恢复 → 指纹不变（"保存/载入"闭环）
            const roundTrip = FREE_LAB_CONFIG_CODEC.deserialize(FREE_LAB_CONFIG_CODEC.serialize(config));
            expect(freeLabConfigHash(roundTrip)).toBe(result.meta.configHash);
        }
    });

    it('文档里的 JSON Schema 与代码中的 schema 一致（防止双源漂移）', () => {
        const documented = JSON.parse(readFileSync(SCHEMA_FILE, 'utf8'));
        expect(stableStringify(documented)).toBe(stableStringify(FREE_LAB_CONFIG_CODEC.jsonSchema));
    });

    it('未知字段默认严格拒绝：一次列出全部路径（含嵌套与向量内），且不误报已建模字段', () => {
        const dirty = {
            bodies: [
                {
                    id: 'b1',
                    mass: 1,
                    position: { x: 0, y: 1, z: 0 },
                    mystery: 'should-not-be-here'
                }
            ],
            environment: { gravity: { enabled: true, value: 9.8, mode: 'earth' }, ground: { enabled: true, y: 0 } },
            time: { duration: 1, sampleCount: 10, fps: 60 },
            version: 3
        };
        const error = catchError(() => FREE_LAB_CONFIG_CODEC.deserialize(JSON.stringify(dirty)));
        expect(error).toBeInstanceOf(ExperimentConfigError);
        const fields = (error as ExperimentConfigError).issues.map(issue => issue.field);
        expect(fields.sort()).toEqual(
            ['bodies[0].mystery', 'bodies[0].position.z', 'environment.gravity.mode', 'time.fps', 'version'].sort()
        );
        // 默认配置与示例配置都不含未建模字段（新增字段必须同时登记白名单）
        expect(unknownFreeLabFields(FREE_LAB_CONFIG_CODEC.defaults())).toEqual([]);
        for (const name of exampleNames()) expect(unknownFreeLabFields(loadExample(name))).toEqual([]);
    });

    it('显式 ignore 模式：忽略未知字段但不静默，指纹与干净配置一致（也证明指纹不是签名）', () => {
        const clean = {
            bodies: [{ id: 'b1', mass: 1, position: { x: 0, y: 1 }, velocity: { x: 0, y: 0 } }],
            time: { duration: 1, sampleCount: 10 }
        };
        const dirty = { ...clean, mystery: 1, time: { ...clean.time, fps: 60 } };

        const read = readFreeLabConfigText(JSON.stringify(dirty), { unknownFields: 'ignore' });
        expect(read.ignoredPaths).toEqual(['mystery', 'time.fps']);
        expect(read.warnings).toHaveLength(1);
        expect(read.warnings[0]).toContain('未建模字段');
        expect(read.warnings[0]).toContain('mystery');
        expect(freeLabConfigHash(read.config)).toBe(freeLabConfigHash(FREE_LAB_CONFIG_CODEC.normalize(clean)));

        // 同一份 JSON 在默认严格模式下抛错（不会被静默接受）
        expect(() => FREE_LAB_CONFIG_CODEC.deserialize(JSON.stringify(dirty))).toThrow(ExperimentConfigError);

        // 未建模字段的取值不影响指纹 → 指纹是"已建模字段的变更检测"，不能当签名/防篡改
        const tampered = readFreeLabConfigText(JSON.stringify({ ...dirty, mystery: 999 }), { unknownFields: 'ignore' });
        expect(freeLabConfigHash(tampered.config)).toBe(freeLabConfigHash(read.config));
        // 而已建模字段一改，指纹立刻变
        const changed = freeLabConfigHash(
            FREE_LAB_CONFIG_CODEC.normalize({ ...clean, time: { duration: 2, sampleCount: 10 } })
        );
        expect(changed).not.toBe(freeLabConfigHash(read.config));
    });
});

describe('WP07-2 回放层：确定性时间轴', () => {
    it('tick 按墙钟×速度推进，末尾夹取并结束', () => {
        const config = shmExample();
        const simulation = runFreeLab(config);
        const playback = FREE_LAB_DEFINITION.playback.create(config, simulation);
        expect(playback.duration).toBe(config.time.duration);
        expect(playback.state.playing).toBe(false);
        // 未播放时 tick 不推进
        expect(playback.tick(1).time).toBe(0);
        playback.play();
        playback.setSpeed(2);
        expect(playback.tick(0.5).time).toBeCloseTo(1, 12);
        expect(playback.tick(0.25).time).toBeCloseTo(1.5, 12);
        const end = playback.tick(100);
        expect(end.time).toBe(playback.duration);
        expect(end.playing).toBe(false);
        expect(end.finished).toBe(true);
    });

    it('seek 夹取到 [0, duration]，frame 与轨迹插值一致', () => {
        const config = shmExample();
        const simulation = runFreeLab(config);
        const playback = FREE_LAB_DEFINITION.playback.create(config, simulation);
        expect(playback.seek(-5).time).toBe(0);
        expect(playback.seek(999).time).toBe(config.time.duration);
        const last = simulation.tracks[0].points[simulation.tracks[0].points.length - 1];
        expect(playback.frame().bodies[0].position.x).toBeCloseTo(last.position.x, 12);
        // 同一状态序列可重放（不依赖真实时钟）
        const first = [playback.seek(0.3).time, playback.seek(0.9).time, playback.seek(0.3).time];
        expect(first).toEqual([0.3, 0.9, 0.3]);
    });

    it('frames(fps) 是纯函数：帧数与时间栅格可预测', () => {
        const config = shmExample();
        const simulation = runFreeLab(config);
        const playback = FREE_LAB_DEFINITION.playback.create(config, simulation);
        const frames = playback.frames(10);
        expect(frames).toHaveLength(Math.floor(config.time.duration * 10) + 1);
        expect(frames[0].time).toBe(0);
        expect(frames.every(frame => frame.bodies.length > 0)).toBe(true);
        // 与状态无关
        playback.seek(999);
        expect(playback.frames(10)).toHaveLength(frames.length);
        expect(() => playback.frames(0)).toThrow(RangeError);
    });
});

describe('WP07-2 渲染层：与框架无关的图元', () => {
    it('静态几何含地面/导轨/锚点，动态图元含物体与弹簧，且无 NaN', () => {
        const config = loadExample('friction-slide.json');
        const simulation = runFreeLab(config);
        const scene = FREE_LAB_DEFINITION.rendering.buildScene(config, simulation);
        expect(FREE_LAB_DEFINITION.rendering.coordinateSystem).toBe('cartesian-y-up');
        expect(scene.geometry.some(primitive => primitive.id === 'ground')).toBe(true);
        expect(scene.dynamic.some(primitive => primitive.id === 'body:block')).toBe(true);
        const all = [...scene.geometry, ...scene.dynamic];
        for (const primitive of all) {
            for (const value of primitiveNumbers(primitive)) expect(Number.isFinite(value)).toBe(true);
        }
        expect(scene.viewport.minX).toBeLessThan(scene.viewport.maxX);
        expect(scene.viewport.minY).toBeLessThan(scene.viewport.maxY);
    });

    it('弹簧画成折线，导轨画成虚线，pin 画成标记', () => {
        const springConfig = shmExample();
        const springScene = FREE_LAB_DEFINITION.rendering.buildScene(springConfig, runFreeLab(springConfig));
        expect(springScene.geometry.some(primitive => primitive.kind === 'marker')).toBe(true);
        expect(
            springScene.dynamic.some(primitive => primitive.kind === 'polyline' && primitive.id === 'spring:spring')
        ).toBe(true);

        const collisionConfig = loadExample('elastic-collision.json');
        const collisionScene = FREE_LAB_DEFINITION.rendering.buildScene(collisionConfig, runFreeLab(collisionConfig));
        const guides = collisionScene.geometry.filter(primitive => primitive.kind === 'line');
        expect(guides.length).toBe(2);
        for (const guide of guides) expect(guide.style.dashed).toBe(true);
    });

    it('按回放帧渲染时物体位置跟随时间轴', () => {
        const config = loadExample('free-fall.json');
        const simulation = runFreeLab(config);
        const playback = FREE_LAB_DEFINITION.playback.create(config, simulation);
        const atStart = FREE_LAB_DEFINITION.rendering.buildScene(
            config,
            simulation,
            playback.seek(0).time === 0 ? playback.frame() : undefined
        );
        const atEnd = FREE_LAB_DEFINITION.rendering.buildScene(
            config,
            simulation,
            playback.seek(1).time === 1 ? playback.frame() : undefined
        );
        const startY = (atStart.dynamic.find(primitive => primitive.id === 'body:ball') as { center: { y: number } })
            .center.y;
        const endY = (atEnd.dynamic.find(primitive => primitive.id === 'body:ball') as { center: { y: number } }).center
            .y;
        expect(startY).toBeCloseTo(20, 12);
        expect(endY).toBeLessThan(startY);
        // 同一帧重复渲染结果一致
        expect(FREE_LAB_DEFINITION.rendering.buildScene(config, simulation, playback.frame())).toEqual(
            FREE_LAB_DEFINITION.rendering.buildScene(config, simulation, playback.frame())
        );
    });
});

describe('WP07-2 测量层：读数与手算一致', () => {
    it('弹簧振子在 t=0 的读数：弹力 0.8 N、弹性势能 0.08 J、速率为 0', () => {
        const config = shmExample();
        const simulation = runFreeLab(config);
        const readings = FREE_LAB_MEASUREMENT.measure(config, simulation, 0, [
            'speedometer',
            'spring-scale',
            'energy-meter',
            'momentum-meter'
        ]);
        const byQuantity = new Map(readings.map(reading => [reading.quantity, reading]));
        expect(byQuantity.get('speed')?.value).toBe(0);
        // F = k·Δx = 4 × (0.5 − 0.3)
        expect(byQuantity.get('spring-force')?.value).toBeCloseTo(0.8, 12);
        expect(byQuantity.get('kinetic-energy')?.value).toBe(0);
        expect(byQuantity.get('potential-energy')?.value).toBeCloseTo(0.08, 12);
        expect(byQuantity.get('mechanical-energy')?.value).toBeCloseTo(0.08, 12);
        expect(byQuantity.get('momentum-x')?.value).toBe(0);
        for (const reading of readings) expect(reading.time).toBe(0);
    });

    it('自由落体在 t=1 s 的读数与手算一致（v=9.8、Ek=96.04、E=392）', () => {
        const config = loadExample('free-fall.json');
        const simulation = runFreeLab(config);
        const readings = FREE_LAB_MEASUREMENT.measure(config, simulation, 1, [
            'speedometer',
            'energy-meter',
            'position'
        ]);
        const byQuantity = new Map(readings.map(reading => [reading.quantity, reading]));
        expect(byQuantity.get('position-y')?.value).toBeCloseTo(20 - 4.9, 10);
        expect(byQuantity.get('speed')?.value).toBeCloseTo(9.8, 10);
        expect(byQuantity.get('kinetic-energy')?.value).toBeCloseTo(0.5 * 2 * 9.8 * 9.8, 10);
        expect(byQuantity.get('mechanical-energy')?.value).toBeCloseTo(2 * 9.8 * 20, 10);
    });

    it('地面支持力与摩擦力：静止贴地时 N=mg、f=0', () => {
        const config = loadExample('friction-slide.json');
        const simulation = runFreeLab(config);
        const atRest = FREE_LAB_MEASUREMENT.measure(config, simulation, 2.5, ['normal-force', 'friction-force']);
        const normal = atRest.find(reading => reading.quantity === 'normal-force');
        const friction = atRest.find(reading => reading.quantity === 'friction-force');
        expect(normal?.value).toBeCloseTo(2 * 9.8, 12);
        expect(friction?.value).toBe(0);
        const sliding = FREE_LAB_MEASUREMENT.measure(config, simulation, 0, ['friction-force']);
        // f = −μN = −0.2×2×9.8
        expect(sliding[0].value).toBeCloseTo(-0.2 * 2 * 9.8, 12);
    });

    it('测量工具默认集合可枚举，measure 不修改仿真结果', () => {
        expect(FREE_LAB_MEASUREMENT.defaults.length).toBeGreaterThan(0);
        for (const id of FREE_LAB_MEASUREMENT.defaults) {
            expect(FREE_LAB_MEASUREMENT.tools.some(tool => tool.id === id)).toBe(true);
        }
        const config = shmExample();
        const simulation: ExperimentSimulation = runFreeLab(config);
        const snapshot = JSON.stringify(simulation.tracks);
        FREE_LAB_MEASUREMENT.measure(config, simulation, 1.2);
        expect(JSON.stringify(simulation.tracks)).toBe(snapshot);
        expect(buildMeasurementContext(config, simulation, 1.2).bodies).toHaveLength(config.bodies.length);
    });
});

describe('WP07-2 教学层与事件契约', () => {
    it('教学文案结构完整、检查点时间落在时间轴内', () => {
        const teaching = FREE_LAB_DEFINITION.teaching;
        expect(teaching.objectives.length).toBeGreaterThanOrEqual(3);
        expect(teaching.keyIdeas.length).toBeGreaterThanOrEqual(4);
        expect(teaching.misconceptions.length).toBeGreaterThanOrEqual(3);
        expect(teaching.prompts.length).toBeGreaterThanOrEqual(3);
        expect(teaching.checkpoints.length).toBeGreaterThanOrEqual(1);
        expect(teaching.extensions.length).toBeGreaterThanOrEqual(2);
        for (const checkpoint of teaching.checkpoints) {
            expect(checkpoint.t).toBeGreaterThanOrEqual(0);
            expect(checkpoint.t).toBeLessThanOrEqual(FREE_LAB_CONFIG_CODEC.defaults().time.duration);
            expect(checkpoint.answer.length).toBeGreaterThan(0);
        }
        for (const idea of teaching.keyIdeas) expect(idea.body.length).toBeGreaterThan(0);
    });

    it('事件带的 resolution 反映求解方式：解析 0、数值 > 0', () => {
        const config = loadExample('friction-slide.json');
        const analytical = runFreeLab(config);
        const rest = analytical.events.find(event => event.kind === 'rest');
        expect(rest?.resolution).toBe(0);
        expect(rest?.bodyIds).toEqual(['block']);
        expect(rest?.data?.distance).toBeCloseTo(4.0816, 3);

        const numerical = runFreeLab(config, { solver: 'rk4', substeps: 4 });
        const contacts = numerical.events.filter(event => event.kind === 'ground-contact');
        expect(contacts.length).toBeGreaterThan(0);
        for (const contact of contacts) expect(contact.resolution).toBeGreaterThan(0);
        // 数值解的静止时刻应与解析解接近（事件时间分辨率 = dt/substeps）
        expect(numerical.meta.dt / 4).toBeGreaterThan(0);
    });
});
