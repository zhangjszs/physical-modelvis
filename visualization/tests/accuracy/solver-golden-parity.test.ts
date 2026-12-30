/**
 * WP07 增量 1 — 全场景 golden 对拍（123 个实验行为不变）。
 *
 * 基线：`fa8d487` + 阶段 3 累积补丁（应用 WP07 任何改动之前）抓取的
 * `fixtures/wp07-solver-golden.json`。此后 `solveProblem` 多了一层显式路由查表，
 * 本测试证明**默认路径的数值一个都没变**。
 *
 * 对拍口径（容差写死在这里）：
 *   1. **摘要哈希**：轨迹 / 关键帧 / 图表 / 诊断 / extra 全部数值先按
 *      "12 位有效数字" 舍入（`round12`），再整体 SHA-256 取前 32 位十六进制。
 *      12 位有效数字 ≈ 相对容差 5e-13，足以吸收 IEEE 末位舍入差异，又远小于
 *      任何物理可判差异（例如 1e-9 m 级）；哈希相等即"逐位一致"。
 *   2. **抽样数值**：轨迹首/中/末点与每个图表首末点逐字段比较，
 *      相对容差 `1e-12`（绝对量 < 1 时退化为绝对容差 1e-12）。
 *   3. **路由一致性**：`solveProblem(p)` 与 `getModel(p.model).solveWithMeta(p)`
 *      除两个时间戳字段外逐位相等。
 *   4. **meta 标签契约**：每个场景的 `result.meta.solver` 必须等于能力表
 *      `metaLabel`（`computed` 除外）。
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

import { loadAllScenes, getScenesSync } from '../../src/scenes/sceneRegistry';
import { solveProblem, getModel, getCapability, MODEL_SOLVER_ROUTES } from 'physics-core';
import type { SimulationResult } from 'physics-core';

const REL_TOL = 1e-12;

/** 12 位有效数字舍入 — 与基线抓取脚本完全一致的实现 */
function round12(v: number): number {
    if (!Number.isFinite(v)) return v;
    if (v === 0) return 0;
    const digits = 12 - Math.floor(Math.log10(Math.abs(v))) - 1;
    const f = Math.pow(10, Math.max(-300, Math.min(300, digits)));
    return Math.round(v * f) / f;
}

function canon(v: unknown): unknown {
    if (typeof v === 'number') return round12(v);
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
        const out: Record<string, unknown> = {};
        for (const k of Object.keys(v as Record<string, unknown>).sort())
            out[k] = canon((v as Record<string, unknown>)[k]);
        return out;
    }
    return v;
}

function sha(v: unknown): string {
    return createHash('sha256')
        .update(JSON.stringify(canon(v)) ?? 'undefined')
        .digest('hex')
        .slice(0, 32);
}

interface ChartSeriesLike {
    points?: Array<{ x: number; y: number }>;
}

function digest(result: SimulationResult) {
    const traj = result.trajectories.map(points => ({
        n: points.length,
        first: points[0],
        mid: points[Math.floor(points.length / 2)],
        last: points[points.length - 1]
    }));
    const charts = Object.entries(result.charts as Record<string, unknown>).filter(([, v]) => v);
    const chartDigests: Record<string, unknown> = {};
    for (const [k, v] of charts) {
        const series = v as ChartSeriesLike;
        chartDigests[k] = {
            n: series.points?.length ?? 0,
            sha: sha(series.points),
            first: series.points?.[0],
            last: series.points?.[series.points.length - 1]
        };
    }
    return {
        solver: result.meta.solver,
        model: result.meta.model,
        version: result.meta.version,
        trajectories: { n: result.trajectories.length, sha: sha(result.trajectories), spans: traj },
        keyframes: { n: result.keyframes.length, sha: sha(result.keyframes) },
        charts: { keys: charts.map(([k]) => k).sort(), sha: sha(chartDigests), series: chartDigests },
        diagnostics: {
            sha: sha(result.diagnostics),
            maxValues: result.diagnostics.maxValues,
            conserved: result.diagnostics.conservedQuantities.map(c => ({
                name: c.name,
                initial: c.initialValue,
                final: c.finalValue,
                maxDeviation: c.maxDeviation,
                conserved: c.conserved
            })),
            rangeCheck: result.diagnostics.rangeCheck.withinRange
        },
        extra: result.extra ? { keys: Object.keys(result.extra).sort(), sha: sha(result.extra) } : null,
        explanation: { summary: result.explanation.summary, steps: result.explanation.steps.length },
        warnings: result.warnings.length,
        errors: result.errors.length
    };
}

function digestSha(result: SimulationResult): string {
    return sha(digest(result));
}

/** 相对容差比较（|b| < 1 时退化为绝对容差） */
function near(actual: number | undefined, expected: number | undefined, tol = REL_TOL): boolean {
    if (actual === undefined || expected === undefined) return actual === expected;
    if (!Number.isFinite(actual) || !Number.isFinite(expected)) return actual === expected;
    const scale = Math.max(Math.abs(expected), 1);
    return Math.abs(actual - expected) <= tol * scale;
}

interface PointLike {
    t?: number;
    position?: { x: number; y: number };
    velocity?: { x: number; y: number };
    kineticEnergy?: number;
    potentialEnergy?: number;
}

function expectPointNear(actual: PointLike | undefined, expected: PointLike | undefined, where: string): void {
    if (!expected) {
        expect(actual, where).toBeUndefined();
        return;
    }
    expect(actual, `${where}: 缺轨迹点`).toBeDefined();
    expect(near(actual!.t, expected.t), `${where}.t: ${actual!.t} vs ${expected.t}`).toBe(true);
    expect(near(actual!.position?.x, expected.position?.x), `${where}.position.x`).toBe(true);
    expect(near(actual!.position?.y, expected.position?.y), `${where}.position.y`).toBe(true);
    expect(near(actual!.velocity?.x, expected.velocity?.x), `${where}.velocity.x`).toBe(true);
    expect(near(actual!.velocity?.y, expected.velocity?.y), `${where}.velocity.y`).toBe(true);
    expect(near(actual!.kineticEnergy, expected.kineticEnergy), `${where}.kineticEnergy`).toBe(true);
    expect(near(actual!.potentialEnergy, expected.potentialEnergy), `${where}.potentialEnergy`).toBe(true);
}

const GOLDEN = JSON.parse(readFileSync(resolve(import.meta.dirname, 'fixtures/wp07-solver-golden.json'), 'utf8')) as {
    total: number;
    records: Record<
        string,
        {
            scene: string;
            model: string;
            solver: string;
            sha: string;
            traj: Array<{ n: number; first?: PointLike; mid?: PointLike; last?: PointLike }>;
            chartKeys: string[];
            chartSeries: Record<
                string,
                { n: number; first?: { x: number; y: number }; last?: { x: number; y: number } }
            >;
            conserved: Array<{
                name: string;
                initial: number;
                final: number;
                maxDeviation: number;
                conserved: boolean;
            }>;
            maxValues: Record<string, number>;
            withinRange: boolean;
            warnings: number;
            errors: number;
        }
    >;
};

beforeAll(async () => {
    await loadAllScenes();
});

describe('WP07 golden: 123 场景默认路径数值不变', () => {
    it('场景数与基线一致（123）', () => {
        expect(GOLDEN.total).toBe(123);
        expect(getScenesSync()).toHaveLength(123);
        expect(Object.keys(GOLDEN.records)).toHaveLength(123);
    });

    it('每个场景的结果摘要哈希与基线完全一致（轨迹/关键帧/图表/诊断/extra）', () => {
        const drifted: string[] = [];
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id];
            expect(base, `基线缺场景 ${scene.id}`).toBeDefined();
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const result = solveProblem(scene.buildProblem(params));
            if (digestSha(result) !== base!.sha) drifted.push(scene.id);
        }
        expect(drifted).toEqual([]);
    });

    it('轨迹首/中/末点与图表首末点数值一致（相对容差 1e-12）', () => {
        for (const scene of getScenesSync()) {
            const base = GOLDEN.records[scene.id]!;
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const result = solveProblem(scene.buildProblem(params));

            expect(result.trajectories.length, `${scene.id}: 轨迹条数`).toBe(base.traj.length);
            result.trajectories.forEach((points, ti) => {
                const span = base.traj[ti]!;
                expect(points.length, `${scene.id}: 轨迹 ${ti} 点数`).toBe(span.n);
                expectPointNear(points[0], span.first, `${scene.id}: 轨迹 ${ti}[0]`);
                expectPointNear(points[Math.floor(points.length / 2)], span.mid, `${scene.id}: 轨迹 ${ti}[mid]`);
                expectPointNear(points[points.length - 1], span.last, `${scene.id}: 轨迹 ${ti}[last]`);
            });

            expect(
                Object.keys(result.charts)
                    .filter(k => (result.charts as Record<string, unknown>)[k])
                    .sort()
            ).toEqual(base.chartKeys);
            for (const key of base.chartKeys) {
                const series = (result.charts as Record<string, ChartSeriesLike>)[key]!;
                const expected = base.chartSeries[key]!;
                expect(series.points?.length ?? 0, `${scene.id}: 图表 ${key} 点数`).toBe(expected.n);
                for (const [label, idx] of [
                    ['first', 0],
                    ['last', (series.points?.length ?? 1) - 1]
                ] as const) {
                    const actualPt = series.points?.[idx];
                    const expectedPt = expected[label];
                    if (!expectedPt) {
                        expect(actualPt, `${scene.id}: 图表 ${key}.${label}`).toBeUndefined();
                        continue;
                    }
                    expect(near(actualPt?.x, expectedPt.x), `${scene.id}: 图表 ${key}.${label}.x`).toBe(true);
                    expect(near(actualPt?.y, expectedPt.y), `${scene.id}: 图表 ${key}.${label}.y`).toBe(true);
                }
            }

            expect(result.diagnostics.rangeCheck.withinRange, `${scene.id}: rangeCheck`).toBe(base.withinRange);
            expect(result.warnings.length, `${scene.id}: 告警条数`).toBe(base.warnings);
            expect(result.errors.length, `${scene.id}: 错误条数`).toBe(base.errors);
            for (const cq of base.conserved) {
                const actual = result.diagnostics.conservedQuantities.find(c => c.name === cq.name);
                expect(actual, `${scene.id}: 守恒量 ${cq.name} 缺失`).toBeDefined();
                expect(near(actual!.initialValue, cq.initial), `${scene.id}: ${cq.name}.initial`).toBe(true);
                expect(near(actual!.finalValue, cq.final), `${scene.id}: ${cq.name}.final`).toBe(true);
                expect(near(actual!.maxDeviation, cq.maxDeviation), `${scene.id}: ${cq.name}.maxDeviation`).toBe(true);
                expect(actual!.conserved).toBe(cq.conserved);
            }
            for (const [key, value] of Object.entries(base.maxValues)) {
                expect(near(result.diagnostics.maxValues[key], value), `${scene.id}: maxValues.${key}`).toBe(true);
            }
        }
    });

    it('solveProblem(p) 与 getModel(p.model).solveWithMeta(p) 逐位一致（路由不改数值）', () => {
        for (const scene of getScenesSync()) {
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const problem = scene.buildProblem(params);
            const routed = solveProblem(problem);
            const direct = getModel(problem.model).solveWithMeta(problem);
            const strip = (r: SimulationResult) => ({ ...r, meta: { ...r.meta, computationTime: 0, timestamp: '' } });
            expect(strip(routed), `${scene.id}: 路由路径与模型直调不一致`).toEqual(strip(direct));
        }
    });

    it('meta.solver 标签与能力表 metaLabel 一致（computed 除外）', () => {
        const mismatched: string[] = [];
        for (const scene of getScenesSync()) {
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const result = solveProblem(scene.buildProblem(params));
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
            const params = Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
            const problem = scene.buildProblem(params);
            expect(MODEL_SOLVER_ROUTES[problem.model], `${scene.id}: ${problem.model} 无路由`).toBeDefined();
            expect(getCapability(problem.model).native).toContain(MODEL_SOLVER_ROUTES[problem.model]);
        }
    });
});

describe('WP07 golden: 基线文件自述完整性', () => {
    it('基线记录字段齐全（每场景含 sha / traj / chartKeys / conserved）', () => {
        const missing: string[] = [];
        for (const [id, rec] of Object.entries(GOLDEN.records)) {
            if (!rec.sha || !Array.isArray(rec.traj) || !Array.isArray(rec.chartKeys) || !Array.isArray(rec.conserved))
                missing.push(id);
        }
        expect(missing).toEqual([]);
        // 基线必须来自 fa8d487 + 阶段3 补丁（版本号与模型名同时存在）
        const sample = GOLDEN.records['projectile']!;
        expect(sample.model).toBe('projectile');
        expect(sample.solver).toBe('analytical');
        expect(sample.traj.length).toBeGreaterThan(0);
    });
});
