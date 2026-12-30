/**
 * WP07 增量 1 — 全场景 golden 对拍（123 个实验行为不变）。
 *
 * 基线：[`fixtures/wp07-solver-golden.json`](./fixtures/wp07-solver-golden.json)，
 * 在 `fa8d487` + 本增量累积补丁的工作树上、用**默认路由**抓取，由
 * [`scripts/wp07-solver-golden.mts`](../../../scripts/wp07-solver-golden.mts) 生成。
 * 此后 `solveProblem` 多了一层显式路由查表，本测试证明默认路径的数值一个都没变。
 *
 * 判据（**逐点数值容差，没有哈希**）：
 *   1. 每个采样点按 `|Δ| ≤ tol × max(|期望|, 1)` 比较；`tol` 逐场景存进基线，
 *      由该场景「1 ulp libm 扰动放大倍数 × 1000」实测得出，下限 1e-12、上限 1e-6。
 *   2. 采样覆盖每条轨迹/每个图表序列的 9 个等距点（含首/中/末点）、全部关键帧、
 *      全部守恒量与 `maxValues`。
 *   3. 结构不变量（条数、点数、键集合、`rangeCheck`、告警/错误/讲解步数）严格相等。
 *   4. 路由一致性：`solveProblem(p)` 与 `getModel(p.model).solveWithMeta(p)`
 *      除两个时间戳字段外逐位相同。
 *
 * 为什么不再用「12 位有效数字哈希」：那个判据自身调用 `Math.pow(10, d)`，
 * 而 V8 在 Node 22→26 之间改了它的末位实现，同一份物理结果会算出不同哈希 ——
 * 实测原始数值 118/123 场景逐位相同、5 个场景差 ≤3.2e-16，摘要却漂移 18 个。
 * 根因与复现见 [`docs/wp07/GOLDEN-DETERMINISM.md`](../../../docs/wp07/GOLDEN-DETERMINISM.md)。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { loadAllScenes, getScenesSync } from '../../src/scenes/sceneRegistry';
import { solveProblem, getModel, getCapability, MODEL_SOLVER_ROUTES } from 'physics-core';
import type { SimulationResult } from 'physics-core';

/** 轨迹采样元组：[index, t, x, y, vx, vy, ax, ay, ke, pe]（见基线 `layout` 字段） */
type TrajectorySample = [number, number, number, number, number, number, number, number, number, number];
/** 图表采样元组：[index, x, y] */
type ChartSample = [number, number, number];
/** 关键帧元组：[t, x, y, vx, vy] */
type KeyframeTuple = [number, number, number, number, number];
/** 守恒量元组：[name, initial, final, maxDeviation, conserved] */
type ConservedTuple = [string, number, number, number, boolean];

interface SceneRecord {
    scene: string;
    model: string;
    solver: string;
    tol: number;
    amp: { repeat: number; param: number; libm: number };
    class: 'bit-stable' | 'bounded' | 'capped';
    branchSensitive: boolean;
    reason: string;
    traj: Array<{ n: number; samples: TrajectorySample[] }>;
    keyframes: KeyframeTuple[];
    charts: Record<string, { n: number; samples: ChartSample[] }>;
    chartKeys: string[];
    conserved: ConservedTuple[];
    maxValues: Record<string, number>;
    withinRange: boolean;
    warnings: number;
    errors: number;
    steps: number;
}

interface Golden {
    schema: number;
    note: string;
    layout: Record<string, string[]>;
    environment: { node: string; v8: string; capturedAt: string };
    tolerance: { policy: string; floor: number; cap: number; metric: string };
    total: number;
    records: Record<string, SceneRecord>;
}

const GOLDEN = JSON.parse(
    readFileSync(resolve(import.meta.dirname, 'fixtures/wp07-solver-golden.json'), 'utf8')
) as Golden;

/** 逐场景求解结果缓存（各项断言共用一次求解，避免重复计算） */
const RESULTS = new Map<string, SimulationResult>();

function paramsOf(scene: { parameters: Array<{ name: string; default: number }> }): Record<string, number> {
    return Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
}

function resultOf(sceneId: string): SimulationResult {
    const cached = RESULTS.get(sceneId);
    if (!cached) throw new Error(`场景 ${sceneId} 未求解`);
    return cached;
}

/**
 * 基线里的 `null` 表示"引擎没给这个字段"（JSON 不保留 `undefined`/`NaN`）。
 * 统一归一成 `NaN`，两个 `NaN` 视为相等，与引擎语义一致。
 */
function numOf(value: number | null | undefined): number {
    return typeof value === 'number' ? value : Number.NaN;
}

function checkField(
    diffs: string[],
    scene: string,
    path: string,
    actual: number | null | undefined,
    expected: number | null | undefined,
    tol: number
): void {
    const a = numOf(actual);
    const e = numOf(expected);
    if (Number.isNaN(a) && Number.isNaN(e)) return;
    if (a === e) return;
    const scale = Math.max(Math.abs(e), 1);
    const deviation = Math.abs(a - e) / scale;
    if (deviation > tol) {
        diffs.push(
            `${scene}: ${path} 实际=${a} 基线=${e} 相对偏差=${deviation.toExponential(3)} > tol=${tol.toExponential(1)}`
        );
    }
}

function checkCount(diffs: string[], scene: string, path: string, actual: number, expected: number): void {
    if (actual !== expected) diffs.push(`${scene}: ${path} 实际=${actual} 基线=${expected}`);
}

function report(diffs: string[], headline: string): void {
    const shown = diffs.slice(0, 40).join('\n');
    expect(diffs.length, `${headline}（共 ${diffs.length} 处，最多展示 40 处）\n${shown}`).toBe(0);
}

beforeAll(async () => {
    await loadAllScenes();
    for (const scene of getScenesSync()) {
        RESULTS.set(scene.id, solveProblem(scene.buildProblem(paramsOf(scene))));
    }
});

describe('WP07 golden: 123 场景默认路径数值不变（逐点容差）', () => {
    it('基线元数据完整：123 场景、每场景有实测容差与灵敏度', () => {
        expect(GOLDEN.schema).toBe(2);
        expect(GOLDEN.total).toBe(123);
        expect(getScenesSync()).toHaveLength(123);
        expect(Object.keys(GOLDEN.records)).toHaveLength(123);
        expect(GOLDEN.tolerance.floor).toBe(1e-12);
        expect(GOLDEN.tolerance.cap).toBe(1e-6);
        // 采样元组的字段顺序必须与测试读取顺序一致，否则断言会静默错位
        expect(GOLDEN.layout.trajectorySample).toHaveLength(10);
        expect(GOLDEN.layout.chartSample).toEqual(['index', 'x', 'y']);

        const missing: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id];
            if (!base) {
                missing.push(`${scene.id}(无基线)`);
                continue;
            }
            if (!(base.tol >= GOLDEN.tolerance.floor && base.tol <= GOLDEN.tolerance.cap))
                missing.push(`${scene.id}(tol 越界)`);
            if (!base.amp || typeof base.amp.libm !== 'number') missing.push(`${scene.id}(无灵敏度)`);
            if (base.class !== 'bit-stable' && base.class !== 'bounded' && base.class !== 'capped')
                missing.push(`${scene.id}(分类非法)`);
            if (base.class === 'capped' && !base.reason) missing.push(`${scene.id}(capped 但无原因)`);
        }
        expect(missing).toEqual([]);
    });

    it('轨迹采样点（9 点含首/中/末）在逐场景容差内', () => {
        const diffs: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id]!;
            const result = resultOf(scene.id);
            checkCount(diffs, scene.id, '轨迹条数', result.trajectories.length, base.traj.length);
            result.trajectories.forEach((points, ti) => {
                const span = base.traj[ti];
                if (!span) {
                    diffs.push(`${scene.id}: 基线缺轨迹 ${ti}`);
                    return;
                }
                checkCount(diffs, scene.id, `轨迹${ti} 点数`, points.length, span.n);
                for (const [i, t, x, y, vx, vy, ax, ay, ke, pe] of span.samples) {
                    const point = points[i];
                    if (!point) {
                        diffs.push(`${scene.id}: 轨迹${ti}[${i}] 不存在`);
                        continue;
                    }
                    const at = `轨迹${ti}[${i}]`;
                    checkField(diffs, scene.id, `${at}.t`, point.t, t, base.tol);
                    checkField(diffs, scene.id, `${at}.position.x`, point.position.x, x, base.tol);
                    checkField(diffs, scene.id, `${at}.position.y`, point.position.y, y, base.tol);
                    checkField(diffs, scene.id, `${at}.velocity.x`, point.velocity.x, vx, base.tol);
                    checkField(diffs, scene.id, `${at}.velocity.y`, point.velocity.y, vy, base.tol);
                    checkField(
                        diffs,
                        scene.id,
                        `${at}.acceleration.x`,
                        point.acceleration?.x ?? Number.NaN,
                        ax,
                        base.tol
                    );
                    checkField(
                        diffs,
                        scene.id,
                        `${at}.acceleration.y`,
                        point.acceleration?.y ?? Number.NaN,
                        ay,
                        base.tol
                    );
                    checkField(diffs, scene.id, `${at}.kineticEnergy`, point.kineticEnergy, ke, base.tol);
                    checkField(diffs, scene.id, `${at}.potentialEnergy`, point.potentialEnergy, pe, base.tol);
                }
            });
        }
        report(diffs, '轨迹采样点超出容差');
    });

    it('关键帧数值在逐场景容差内', () => {
        const diffs: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id]!;
            const result = resultOf(scene.id);
            checkCount(diffs, scene.id, '关键帧条数', result.keyframes.length, base.keyframes.length);
            base.keyframes.forEach(([t, x, y, vx, vy], i) => {
                const actual = result.keyframes[i];
                if (!actual) {
                    diffs.push(`${scene.id}: 关键帧 ${i} 不存在`);
                    return;
                }
                checkField(diffs, scene.id, `关键帧${i}.t`, actual.t, t, base.tol);
                checkField(diffs, scene.id, `关键帧${i}.position.x`, actual.position.x, x, base.tol);
                checkField(diffs, scene.id, `关键帧${i}.position.y`, actual.position.y, y, base.tol);
                checkField(diffs, scene.id, `关键帧${i}.velocity.x`, actual.velocity.x, vx, base.tol);
                checkField(diffs, scene.id, `关键帧${i}.velocity.y`, actual.velocity.y, vy, base.tol);
            });
        }
        report(diffs, '关键帧数值超出容差');
    });

    it('图表采样点数值在逐场景容差内', () => {
        const diffs: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id]!;
            const result = resultOf(scene.id);
            const charts = Object.entries(
                result.charts as Record<string, { points?: Array<{ x: number; y: number }> } | undefined>
            ).filter(([, v]) => v);
            const keys = charts.map(([k]) => k).sort();
            if (keys.join(',') !== base.chartKeys.join(',')) {
                diffs.push(`${scene.id}: 图表键集合 实际=[${keys}] 基线=[${base.chartKeys}]`);
            }
            for (const [key, series] of charts) {
                const expected = base.charts[key];
                if (!expected) {
                    diffs.push(`${scene.id}: 基线缺图表 ${key}`);
                    continue;
                }
                const points = series!.points ?? [];
                checkCount(diffs, scene.id, `图表 ${key} 点数`, points.length, expected.n);
                for (const [i, x, y] of expected.samples) {
                    const point = points[i];
                    if (!point) {
                        diffs.push(`${scene.id}: 图表 ${key}[${i}] 不存在`);
                        continue;
                    }
                    checkField(diffs, scene.id, `图表${key}[${i}].x`, point.x, x, base.tol);
                    checkField(diffs, scene.id, `图表${key}[${i}].y`, point.y, y, base.tol);
                }
            }
        }
        report(diffs, '图表采样点超出容差');
    });

    it('守恒量与诊断读数在逐场景容差内，守恒标签不变', () => {
        const diffs: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id]!;
            const result = resultOf(scene.id);
            checkCount(
                diffs,
                scene.id,
                '守恒量条数',
                result.diagnostics.conservedQuantities.length,
                base.conserved.length
            );
            base.conserved.forEach(([name, initial, final, maxDeviation, conserved], i) => {
                const actual = result.diagnostics.conservedQuantities[i];
                if (!actual) {
                    diffs.push(`${scene.id}: 守恒量 ${name} 缺失`);
                    return;
                }
                if (actual.name !== name) diffs.push(`${scene.id}: 守恒量[${i}] 名称 实际=${actual.name} 基线=${name}`);
                if (actual.conserved !== conserved) {
                    diffs.push(`${scene.id}: 守恒量 ${name} 守恒标签 实际=${actual.conserved} 基线=${conserved}`);
                }
                checkField(diffs, scene.id, `${name}.initial`, actual.initialValue, initial, base.tol);
                checkField(diffs, scene.id, `${name}.final`, actual.finalValue, final, base.tol);
                checkField(diffs, scene.id, `${name}.maxDeviation`, actual.maxDeviation, maxDeviation, base.tol);
            });

            const actualMax = result.diagnostics.maxValues;
            const actualKeys = Object.keys(actualMax).sort();
            const baseKeys = Object.keys(base.maxValues).sort();
            if (actualKeys.join(',') !== baseKeys.join(',')) {
                diffs.push(`${scene.id}: maxValues 键集合 实际=[${actualKeys}] 基线=[${baseKeys}]`);
            }
            for (const [key, expected] of Object.entries(base.maxValues)) {
                const actual = actualMax[key];
                if (typeof actual !== 'number') {
                    diffs.push(`${scene.id}: maxValues.${key} 缺失`);
                    continue;
                }
                checkField(diffs, scene.id, `maxValues.${key}`, actual, expected, base.tol);
            }
        }
        report(diffs, '守恒量/诊断读数超出容差');
    });

    it('结构不变量：范围判定、告警/错误/讲解步数不变', () => {
        const diffs: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id]!;
            const result = resultOf(scene.id);
            checkCount(diffs, scene.id, '告警条数', result.warnings.length, base.warnings);
            checkCount(diffs, scene.id, '错误条数', result.errors.length, base.errors);
            checkCount(diffs, scene.id, '讲解步数', result.explanation.steps.length, base.steps);
            if (result.diagnostics.rangeCheck.withinRange !== base.withinRange) {
                diffs.push(
                    `${scene.id}: rangeCheck 实际=${result.diagnostics.rangeCheck.withinRange} 基线=${base.withinRange}`
                );
            }
            if (result.meta.solver !== base.solver) {
                diffs.push(`${scene.id}: meta.solver 实际=${result.meta.solver} 基线=${base.solver}`);
            }
            if (result.meta.model !== base.model) {
                diffs.push(`${scene.id}: meta.model 实际=${result.meta.model} 基线=${base.model}`);
            }
        }
        report(diffs, '结构不变量变化');
    });

    it('solveProblem(p) 与 getModel(p.model).solveWithMeta(p) 逐位一致（路由不改数值）', () => {
        for (const scene of getScenesSync()) {
            const problem = scene.buildProblem(paramsOf(scene));
            const routed = solveProblem(problem);
            const direct = getModel(problem.model).solveWithMeta(problem);
            const strip = (r: SimulationResult) => ({ ...r, meta: { ...r.meta, computationTime: 0, timestamp: '' } });
            expect(strip(routed), `${scene.id}: 路由路径与模型直调不一致`).toEqual(strip(direct));
        }
    });

    it('meta.solver 标签与能力表 metaLabel 一致（computed 除外）', () => {
        const mismatched: string[] = [];
        for (const scene of getScenesSync()) {
            const result = resultOf(scene.id);
            const cap = getCapability(result.meta.model);
            if (cap.metaLabel === 'computed') continue;
            if (result.meta.solver !== cap.metaLabel) {
                mismatched.push(`${scene.id}: ${result.meta.solver} != ${cap.metaLabel} (${result.meta.model})`);
            }
        }
        expect(mismatched).toEqual([]);
    });

    it('每个场景的模型都在路由表内，且路由算法 ∈ 能力表 native', () => {
        for (const scene of getScenesSync()) {
            const problem = scene.buildProblem(paramsOf(scene));
            expect(MODEL_SOLVER_ROUTES[problem.model], `${scene.id}: ${problem.model} 无路由`).toBeDefined();
            expect(getCapability(problem.model).native).toContain(MODEL_SOLVER_ROUTES[problem.model]);
        }
    });
});
