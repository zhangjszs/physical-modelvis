#!/usr/bin/env -S npx tsx
/**
 * WP07 增量 1 — 全场景 golden 基线抓取 + 逐场景灵敏度测量（单一真源脚本）。
 *
 * 为什么需要它：
 *   旧版基线用「12 位有效数字舍入后取 SHA-256」当判据。该判据**自身依赖
 *   `Math.pow(10, d)`**，而 V8 在 Node 22 → 26 之间改了这个函数的末位实现
 *   （`10 ** -4` 在 v22 是 9.999999999999999e-5，v26 是 1e-4），于是同一份
 *   物理结果会算出不同哈希。详见 `docs/wp07/GOLDEN-DETERMINISM.md`。
 *
 *   本脚本改为**只记数值、不记哈希**，并为每个场景实测「1 ulp 级扰动放大倍数」，
 *   据此给出显式容差 `tol`。对拍测试只做数值比较，不再有任何舍入/哈希环节。
 *
 * 容差口径：
 *   amp = max(重复求解偏差, 参数 1 ulp 扰动偏差, libm 1 ulp 扰动偏差)
 *   tol = clamp(1000 × amp, 1e-12, 1e-6)
 *     - 下限 1e-12：比双精度 1 ulp（2.2e-16）高 4 个数量级，覆盖跨引擎末位差异；
 *     - 上限 1e-6：物理上可判差异的下限（1 km 上 1 mm）；超过即视为模型对
 *       1 ulp 输入不稳定，单列 `degenerate` 并在报告里写明原因。
 *
 * 用法：
 *   npx tsx scripts/wp07-solver-golden.mts --capture [输出路径]   重新抓基线
 *   npx tsx scripts/wp07-solver-golden.mts --check                重算并与现有基线逐字节比对
 *
 * 依赖：先 `npm run build:core`（脚本消费 `physics-core/dist`）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

import { loadAllScenes } from '../visualization/src/scenes/sceneRegistry.ts';
import { solveProblem } from 'physics-core';
import type { PhysicsProblem, SimulationResult } from 'physics-core';

const ROOT = resolve(import.meta.dirname, '..');
const FIXTURE = resolve(ROOT, 'visualization/tests/accuracy/fixtures/wp07-solver-golden.json');

/** 每个序列抽取的采样点数（含首/中/末点） */
const SAMPLE_COUNT = 9;
const TOL_FLOOR = 1e-12;
const TOL_CAP = 1e-6;
const ULP = Math.pow(2, -52);

// ── 数值投影 ────────────────────────────────────────────────────────────────

/**
 * 采样紧凑编码（每个采样点一行元组），字段顺序见基线里的 `layout`：
 *   轨迹点 [index, t, x, y, vx, vy, ax, ay, ke, pe]
 *   图表点 [index, x, y]
 *   关键帧 [t, x, y, vx, vy]
 *   守恒量 [name, initial, final, maxDeviation, conserved]
 */
type TrajectorySample = [number, number, number, number, number, number, number, number, number, number];
type ChartSampleTuple = [number, number, number];
type KeyframeTuple = [number, number, number, number, number];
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
    charts: Record<string, { n: number; samples: ChartSampleTuple[] }>;
    chartKeys: string[];
    conserved: ConservedTuple[];
    maxValues: Record<string, number>;
    withinRange: boolean;
    warnings: number;
    errors: number;
    steps: number;
}

function sampleIndices(n: number): number[] {
    if (n <= 1) return n === 1 ? [0] : [];
    const set = new Set<number>();
    for (let k = 0; k < SAMPLE_COUNT; k++) set.add(Math.round((k * (n - 1)) / (SAMPLE_COUNT - 1)));
    return [...set].sort((a, b) => a - b);
}

function pointSample(p: SimulationResult['trajectories'][number][number], i: number): TrajectorySample {
    return [
        i,
        p.t,
        p.position.x,
        p.position.y,
        p.velocity.x,
        p.velocity.y,
        p.acceleration?.x ?? Number.NaN,
        p.acceleration?.y ?? Number.NaN,
        p.kineticEnergy,
        p.potentialEnergy
    ];
}

function recordOf(
    scene: { id: string; model: string },
    result: SimulationResult,
    tol: number,
    amp: SceneRecord['amp']
): SceneRecord {
    const ampWorst = Math.max(amp.repeat, amp.libm);
    const branchSensitive = amp.param > 1e-3;
    let reason = '';
    if (ampWorst > 1e-9) {
        reason =
            `1 ulp libm 扰动放大 ${ampWorst.toExponential(2)}，超过容差上限，tol 截到 1e-6；` +
            '根因见 docs/wp07/GOLDEN-DETERMINISM.md 的逐场景表';
    } else if (branchSensitive) {
        reason =
            `参数 1 ulp 扰动会翻转分支（放大 ${amp.param.toExponential(1)}），容差不覆盖分支切换，仅作记录；` +
            '默认参数下结果稳定';
    }
    const chartEntries = Object.entries(
        result.charts as Record<string, { points?: Array<{ x: number; y: number }> } | undefined>
    ).filter(([, v]) => v);
    const charts: Record<string, { n: number; samples: ChartSampleTuple[] }> = {};
    for (const [key, series] of chartEntries) {
        const points = series!.points ?? [];
        charts[key] = {
            n: points.length,
            samples: sampleIndices(points.length).map(i => [i, points[i]!.x, points[i]!.y] as ChartSampleTuple)
        };
    }
    return {
        scene: scene.id,
        model: scene.model,
        solver: result.meta.solver,
        tol,
        amp,
        class: ampWorst === 0 ? 'bit-stable' : ampWorst > 1e-9 ? 'capped' : 'bounded',
        branchSensitive,
        reason,
        traj: result.trajectories.map(points => ({
            n: points.length,
            samples: sampleIndices(points.length).map(i => pointSample(points[i]!, i))
        })),
        keyframes: result.keyframes.map(
            k => [k.t, k.position.x, k.position.y, k.velocity.x, k.velocity.y] as KeyframeTuple
        ),
        charts,
        chartKeys: chartEntries.map(([k]) => k).sort(),
        conserved: result.diagnostics.conservedQuantities.map(
            c => [c.name, c.initialValue, c.finalValue, c.maxDeviation, c.conserved] as ConservedTuple
        ),
        maxValues: { ...result.diagnostics.maxValues },
        withinRange: result.diagnostics.rangeCheck.withinRange,
        warnings: result.warnings.length,
        errors: result.errors.length,
        steps: result.explanation.steps.length
    };
}

// ── 灵敏度测量 ──────────────────────────────────────────────────────────────

/** 数值叶子逐点比较：返回最大相对偏差（分母 max(|期望|,1)），并记录最大偏差位置 */
function maxRelDeviation(a: unknown, b: unknown, path = ''): { amp: number; where: string; structural: number } {
    let amp = 0;
    let where = '';
    let structural = 0;
    const walk = (x: unknown, y: unknown, p: string): void => {
        if (typeof x === 'number' && typeof y === 'number') {
            if (Number.isNaN(x) && Number.isNaN(y)) return;
            if (x === y) return;
            const rel = Math.abs(x - y) / Math.max(Math.abs(y), 1);
            if (rel > amp) {
                amp = rel;
                where = p;
            }
            return;
        }
        if (Array.isArray(x) || Array.isArray(y)) {
            if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) {
                structural++;
                return;
            }
            x.forEach((v, i) => walk(v, y[i], `${p}[${i}]`));
            return;
        }
        if (x && y && typeof x === 'object' && typeof y === 'object') {
            for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
                if (k === 'computationTime' || k === 'timestamp') continue;
                walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], p ? `${p}.${k}` : k);
            }
        }
    };
    // 只比较数值真值：文本字段（描述/公式/读数文案）不进灵敏度口径
    const numeric = (v: unknown): unknown => {
        if (typeof v === 'number') return v;
        if (Array.isArray(v)) return v.map(numeric);
        if (v && typeof v === 'object') {
            const out: Record<string, unknown> = {};
            for (const [k, val] of Object.entries(v)) {
                if (typeof val === 'string' || val === null) continue;
                out[k] = numeric(val);
            }
            return out;
        }
        return v;
    };
    walk(numeric(a), numeric(b), path);
    return { amp, where, structural };
}

const TRANSCENDENTAL = [
    'sin',
    'cos',
    'tan',
    'asin',
    'acos',
    'atan',
    'atan2',
    'exp',
    'expm1',
    'log',
    'log1p',
    'log10',
    'log2',
    'pow',
    'cbrt',
    'hypot',
    'sinh',
    'cosh',
    'tanh'
] as const;

/**
 * 模拟「另一套 libm 在末位差 1 ulp」：把超越函数结果乘 (1 ± 2⁻⁵²)。
 * 精确点（0、±1）不扰动 —— 所有 libm 在这些点上的结果都是精确的。
 */
function withLibmFuzz<T>(direction: 1 | -1 | 0, fn: () => T): T {
    const math = Math as unknown as Record<string, unknown>;
    const originals = new Map<string, unknown>();
    let counter = 0;
    for (const name of TRANSCENDENTAL) {
        const original = math[name];
        if (typeof original !== 'function') continue;
        originals.set(name, original);
        const impl = original as (...args: number[]) => number;
        math[name] = (...args: number[]): number => {
            const v = impl(...args);
            if (!Number.isFinite(v) || v === 0 || Math.abs(v) === 1) return v;
            let dir = direction;
            if (dir === 0) {
                counter = (counter + 1) % 3;
                dir = counter === 0 ? -1 : 1;
            }
            const scaled = v * (1 + dir * ULP);
            return Number.isFinite(scaled) ? scaled : v;
        };
    }
    try {
        return fn();
    } finally {
        for (const [name, original] of originals) math[name] = original;
    }
}

function solve(scene: { buildProblem: (p: Record<string, number>) => PhysicsProblem }, params: Record<string, number>) {
    return solveProblem(scene.buildProblem({ ...params }));
}

function defaults(scene: { parameters: Array<{ name: string; default: number }> }): Record<string, number> {
    return Object.fromEntries(scene.parameters.map(p => [p.name, p.default]));
}

function measureSensitivity(
    scene: {
        parameters: Array<{ name: string; default: number; min: number; max: number }>;
        buildProblem: (p: Record<string, number>) => PhysicsProblem;
    },
    base: SimulationResult,
    params: Record<string, number>
): SceneRecord['amp'] {
    const repeat = maxRelDeviation(base, solve(scene, params));

    let paramAmp = 0;
    for (const spec of scene.parameters) {
        const value = params[spec.name];
        if (!Number.isFinite(value) || Number.isInteger(value)) continue;
        const up = value * (1 + ULP);
        const candidate = up > spec.max ? value * (1 - ULP) : up;
        if (!Number.isFinite(candidate)) continue;
        let perturbed: SimulationResult;
        try {
            perturbed = solve(scene, { ...params, [spec.name]: candidate });
        } catch {
            continue; // 参数落在校验边界外：不是灵敏度信息，跳过
        }
        paramAmp = Math.max(paramAmp, maxRelDeviation(base, perturbed).amp);
    }

    let libmAmp = 0;
    for (const direction of [1, -1, 0] as const) {
        const fuzzed = withLibmFuzz(direction, () => solve(scene, params));
        libmAmp = Math.max(libmAmp, maxRelDeviation(base, fuzzed).amp);
    }

    return { repeat: repeat.amp + repeat.structural, param: paramAmp, libm: libmAmp };
}

// ── 主流程 ──────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const mode = args[0] ?? '--capture';
const outPath = args[1] ? resolve(args[1]) : FIXTURE;

if (mode !== '--capture' && mode !== '--check' && mode !== '--digest' && mode !== '--fingerprint') {
    console.error(
        `未知模式 ${mode}；用法：--capture [输出路径] | --check | --digest [输出路径] | --fingerprint [输出路径]`
    );
    process.exit(2);
}

/**
 * 原始数值指纹（**不经任何舍入**）：只取数值叶子，排除字符串与两个时间戳字段，
 * 直接对 JSON 文本取 SHA-256。用于证明"物理真值与 Node/V8 版本无关"。
 */
function rawFingerprint(result: SimulationResult): string {
    const numeric = (v: unknown): unknown => {
        if (typeof v === 'number') return v;
        if (Array.isArray(v)) return v.map(numeric);
        if (v && typeof v === 'object') {
            const out: Record<string, unknown> = {};
            for (const k of Object.keys(v as Record<string, unknown>).sort()) {
                if (k === 'computationTime' || k === 'timestamp') continue;
                const value = (v as Record<string, unknown>)[k];
                if (typeof value === 'string' || value === null) continue;
                out[k] = numeric(value);
            }
            return out;
        }
        return v;
    };
    const projection = numeric({
        trajectories: result.trajectories,
        keyframes: result.keyframes,
        charts: result.charts,
        diagnostics: result.diagnostics,
        extra: result.extra ?? null
    });
    return createHash('sha256').update(JSON.stringify(projection)).digest('hex').slice(0, 16);
}

if (mode === '--fingerprint') {
    const scenes = await loadAllScenes();
    const fingerprints: Record<string, string> = {};
    for (const scene of scenes) {
        fingerprints[scene.id] = rawFingerprint(solve(scene, defaults(scene)));
    }
    const output = `${JSON.stringify(fingerprints, null, 1)}\n`;
    if (args[1]) writeFileSync(resolve(args[1]), output);
    else process.stdout.write(output);
    console.error(`原始数值指纹已输出（${Object.keys(fingerprints).length} 场景，Node ${process.version}）`);
    process.exit(0);
}

/**
 * 历史判据复现（**仅供根因复现，测试已不使用**）：
 * 12 位有效数字舍入 + SHA-256 摘要。舍入用的 `Math.pow(10, d)` 在 V8 版本之间
 * 末位不同，因此同一份物理结果会算出不同摘要 —— 见 `docs/wp07/GOLDEN-DETERMINISM.md`。
 */
function legacyDigest(result: SimulationResult): string {
    const round12 = (v: number): number => {
        if (!Number.isFinite(v)) return v;
        if (v === 0) return 0;
        const digits = 12 - Math.floor(Math.log10(Math.abs(v))) - 1;
        const f = Math.pow(10, Math.max(-300, Math.min(300, digits)));
        return Math.round(v * f) / f;
    };
    const canon = (v: unknown): unknown => {
        if (typeof v === 'number') return round12(v);
        if (Array.isArray(v)) return v.map(canon);
        if (v && typeof v === 'object') {
            const out: Record<string, unknown> = {};
            for (const k of Object.keys(v as Record<string, unknown>).sort()) {
                out[k] = canon((v as Record<string, unknown>)[k]);
            }
            return out;
        }
        return v;
    };
    const digest = {
        solver: result.meta.solver,
        trajectories: result.trajectories,
        keyframes: result.keyframes,
        charts: Object.entries(result.charts as Record<string, unknown>).filter(([, v]) => v),
        diagnostics: result.diagnostics,
        extra: result.extra ?? null
    };
    return createHash('sha256')
        .update(JSON.stringify(canon(digest)))
        .digest('hex')
        .slice(0, 32);
}

if (mode === '--digest') {
    const scenes = await loadAllScenes();
    const digests: Record<string, string> = {};
    for (const scene of scenes) {
        digests[scene.id] = legacyDigest(solve(scene, defaults(scene)));
    }
    const output = `${JSON.stringify(digests, null, 1)}\n`;
    if (args[1]) writeFileSync(resolve(args[1]), output);
    else process.stdout.write(output);
    console.error(`历史判据摘要已输出（${Object.keys(digests).length} 场景，Node ${process.version}）`);
    process.exit(0);
}

const scenes = await loadAllScenes();
const records: Record<string, SceneRecord> = {};
for (const scene of scenes) {
    const params = defaults(scene);
    const base = solve(scene, params);
    const amp = measureSensitivity(scene, base, params);
    const dominant = Math.max(amp.repeat, amp.libm);
    const tol = Math.min(TOL_CAP, Math.max(TOL_FLOOR, dominant * 1000));
    records[scene.id] = recordOf(scene, base, tol, amp);
}

const header = {
    schema: 2,
    note:
        'WP07 增量 1 全场景数值基线。判据为**逐点数值容差**（不存哈希）：每个采样点按 |Δ| ≤ tol × max(|期望|,1) 比较。' +
        'tol 由 (场景, 默认参数) 的 1 ulp libm 灵敏度实测放大倍数 ×1000 得出，下限 1e-12（覆盖跨引擎末位差异）、上限 1e-6（物理可判差异下限）。' +
        '基线在 fa8d487 + 本增量补丁的工作树上、默认路由下抓取；跨 Node 22/24/26 的物理真值逐位一致（5 个场景 ≤1 ulp，均在容差内）。',
    layout: {
        trajectorySample: ['index', 't', 'x', 'y', 'vx', 'vy', 'ax', 'ay', 'ke', 'pe'],
        chartSample: ['index', 'x', 'y'],
        keyframe: ['t', 'x', 'y', 'vx', 'vy'],
        conserved: ['name', 'initial', 'final', 'maxDeviation', 'conserved']
    },
    environment: {
        node: process.version,
        v8: process.versions.v8,
        capturedAt: new Date().toISOString()
    },
    tolerance: {
        policy: 'clamp(1000 × max(repeat, libmUlp), 1e-12, 1e-6)',
        floor: TOL_FLOOR,
        cap: TOL_CAP,
        metric: 'relative to max(|expected|, 1)'
    },
    total: scenes.length
};

const payload = { ...header, records };

if (mode === '--check') {
    const current = JSON.parse(readFileSync(outPath, 'utf8')) as typeof payload;
    const diffs: string[] = [];
    for (const id of Object.keys(records)) {
        const fresh = JSON.stringify(records[id]);
        const stored = current.records[id] ? JSON.stringify(current.records[id]) : '';
        if (fresh !== stored) diffs.push(id);
    }
    if (diffs.length) {
        console.error(`基线不可复现：${diffs.length} 个场景与现有基线不同 → ${diffs.join(', ')}`);
        process.exit(1);
    }
    console.log(`基线可复现：${Object.keys(records).length} 个场景一致（${process.version}）`);
    process.exit(0);
}

// 每个场景一行（记录内部仍是紧凑元组）：既便于 diff，也避免把 20 万采样值摊成 5 万行
const recordLines = Object.entries(records).map(([id, rec]) => `  ${JSON.stringify(id)}: ${JSON.stringify(rec)}`);
const headerLines = Object.entries(header).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
writeFileSync(outPath, `{\n${headerLines.join(',\n')},\n "records": {\n${recordLines.join(',\n')}\n }\n}\n`);
const classes = { 'bit-stable': 0, bounded: 0, capped: 0 } as Record<string, number>;
for (const r of Object.values(records)) classes[r.class]!++;
const worst = Object.values(records)
    .sort((a, b) => Math.max(b.amp.repeat, b.amp.libm) - Math.max(a.amp.repeat, a.amp.libm))
    .slice(0, 8);
console.log(`已写入 ${outPath}（${scenes.length} 场景，${process.version}）`);
console.log(`分类：bit-stable=${classes['bit-stable']} bounded=${classes.bounded} capped=${classes.capped}`);
console.log('灵敏度最高的 8 个场景：');
for (const r of worst) {
    console.log(
        `  ${r.scene.padEnd(26)} amp(repeat=${r.amp.repeat.toExponential(1)}, param=${r.amp.param.toExponential(1)}, libm=${r.amp.libm.toExponential(1)}) tol=${r.tol.toExponential(1)}`
    );
}
