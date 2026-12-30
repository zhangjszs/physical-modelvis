#!/usr/bin/env -S npx tsx
/**
 * WP07 增量 3 修正（验收 D5）— 123 个场景在「干净基线 vs 当前提交」上的数值快照对比。
 *
 * 为什么需要它：累积补丁包含 WP01–WP06 与 P2 的全部前序阶段，仓库里的
 * `tests/accuracy/solver-golden-parity.test.ts` 只能证明「此后不再漂移」（它拿当前提交和
 * 当前提交抓的基线比）。要知道**到底哪些场景的数值被前序阶段改过**，必须在干净的
 * `fa8d487` 检出上跑同一套场景、同一份投影，再逐场景对比。
 *
 * 判据：不做舍入、不碰 `Math.pow`（见 docs/wp07/GOLDEN-DETERMINISM.md 的教训），
 * 直接对 `JSON.stringify` 的数值文本取 sha256；不一致的场景再做逐路径相对偏差定位。
 *
 * 用法（两个工作树各跑一次 dump，再在任意一侧跑 compare）：
 *   npx tsx scripts/wp07-baseline-scene-diff.mts --dump /tmp/scene.json
 *   npx tsx scripts/wp07-baseline-scene-diff.mts --compare /tmp/base.json /tmp/head.json diff.md
 *
 * 依赖：先 `npm run build:core`（脚本消费 `physics-core/dist` 与场景注册表）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import { loadAllScenes } from '../visualization/src/scenes/sceneRegistry.ts';
import { solveProblem } from 'physics-core';
import type { SimulationResult } from 'physics-core';

/** 非物理量：不进快照（否则每次运行都不同） */
const IGNORED_KEYS = new Set(['timestamp', 'computationTime', 'capturedAt', 'generatedAt']);

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** 只保留数值与结构：文案/标签变化不算物理漂移，但数组长度与键集合要算 */
function numeric(value: unknown): Json {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (Array.isArray(value)) return value.map(numeric);
    if (value && typeof value === 'object') {
        const out: { [key: string]: Json } = {};
        for (const key of Object.keys(value as Record<string, unknown>).sort()) {
            if (IGNORED_KEYS.has(key)) continue;
            const raw = (value as Record<string, unknown>)[key];
            if (typeof raw === 'string' || raw === undefined || typeof raw === 'boolean') continue;
            out[key] = numeric(raw);
        }
        return out;
    }
    return null;
}

interface SceneSnapshot {
    readonly model: string;
    readonly solver: string;
    readonly fingerprint: string;
    readonly data: Json;
}

function snapshot(result: SimulationResult): SceneSnapshot {
    const data = numeric({
        trajectories: result.trajectories,
        keyframes: result.keyframes,
        charts: result.charts,
        diagnostics: result.diagnostics,
        extra: result.extra ?? null,
        warnings: result.warnings.length,
        errors: result.errors.length
    });
    return {
        model: result.meta.model,
        solver: result.meta.solver,
        fingerprint: createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16),
        data
    };
}

interface Dump {
    readonly node: string;
    readonly total: number;
    readonly records: Record<string, SceneSnapshot | { error: string; model: string }>;
}

interface SceneLike {
    id: string;
    model: string;
    parameters: Array<{ name: string; default: number }>;
    buildProblem: (params: Record<string, number>) => Parameters<typeof solveProblem>[0];
}

async function dump(): Promise<Dump> {
    const scenes = (await loadAllScenes()) as unknown as SceneLike[];
    const records: Dump['records'] = {};
    for (const scene of scenes) {
        const params = Object.fromEntries(scene.parameters.map(spec => [spec.name, spec.default]));
        try {
            records[scene.id] = snapshot(solveProblem(scene.buildProblem({ ...params })));
        } catch (error) {
            records[scene.id] = { model: scene.model, error: error instanceof Error ? error.message : String(error) };
        }
    }
    return { node: process.version, total: scenes.length, records };
}

interface Deviation {
    path: string;
    relative: number;
    base: number | null;
    head: number | null;
}

/** 逐路径比较：返回最大相对偏差与前若干个不一致路径 */
function diffValues(base: Json, head: Json, path = '', out: Deviation[] = []): Deviation[] {
    if (typeof base === 'number' && typeof head === 'number') {
        if (base === head) return out;
        out.push({ path, relative: Math.abs(base - head) / Math.max(Math.abs(base), 1), base, head });
        return out;
    }
    if (Array.isArray(base) && Array.isArray(head)) {
        const length = Math.max(base.length, head.length);
        for (let i = 0; i < length; i += 1) {
            if (i >= base.length || i >= head.length) {
                out.push({ path: `${path}[${i}]`, relative: Number.POSITIVE_INFINITY, base: null, head: null });
                continue;
            }
            diffValues(base[i]!, head[i]!, `${path}[${i}]`, out);
        }
        return out;
    }
    if (base && head && typeof base === 'object' && typeof head === 'object') {
        const keys = new Set([...Object.keys(base), ...Object.keys(head)]);
        for (const key of keys) {
            const a = (base as Record<string, Json>)[key];
            const b = (head as Record<string, Json>)[key];
            if (a === undefined || b === undefined) {
                out.push({
                    path: path ? `${path}.${key}` : key,
                    relative: Number.POSITIVE_INFINITY,
                    base: null,
                    head: null
                });
                continue;
            }
            diffValues(a, b, path ? `${path}.${key}` : key, out);
        }
        return out;
    }
    if (base !== head) out.push({ path, relative: Number.POSITIVE_INFINITY, base: null, head: null });
    return out;
}

function summarize(deviation: Deviation): string {
    const worst = deviation.relative;
    return Number.isFinite(worst) ? worst.toExponential(2) : '结构差异';
}

function compare(basePath: string, headPath: string, outPath: string): void {
    const base = JSON.parse(readFileSync(basePath, 'utf8')) as Dump;
    const head = JSON.parse(readFileSync(headPath, 'utf8')) as Dump;
    const ids = Object.keys(base.records);
    const identical: string[] = [];
    const differing: Array<{ id: string; model: string; worst: string; paths: Deviation[] }> = [];
    for (const id of ids) {
        const a = base.records[id];
        const b = head.records[id];
        if (!a || !b) {
            differing.push({ id, model: '?', worst: '缺失', paths: [] });
            continue;
        }
        if ('error' in a || 'error' in b) {
            const aError = 'error' in a ? a.error : '';
            const bError = 'error' in b ? b.error : '';
            if (aError === bError) identical.push(id);
            else differing.push({ id, model: 'model' in a ? a.model : '?', worst: '错误信息不同', paths: [] });
            continue;
        }
        if (a.fingerprint === b.fingerprint) {
            identical.push(id);
            continue;
        }
        const deviations = diffValues(a.data, b.data).sort((x, y) => y.relative - x.relative);
        differing.push({
            id,
            model: b.model,
            worst: summarize(deviations[0] ?? { path: '', relative: 0, base: null, head: null }),
            paths: deviations.slice(0, 6)
        });
    }

    const lines: string[] = [];
    lines.push('# 123 场景数值快照对比（干净 fa8d487 vs 当前提交）');
    lines.push('');
    lines.push(`- 基线：\`fa8d487\`（Node ${base.node}）`);
    lines.push(`- 当前：\`HEAD\`（Node ${head.node}）`);
    lines.push(`- 场景数：${ids.length}（基线 dump ${base.total} / 当前 dump ${head.total}）`);
    lines.push(`- 逐点一致：**${identical.length}**`);
    lines.push(`- 有数值差异：**${differing.length}**`);
    lines.push('');
    lines.push('判据：轨迹、关键帧、图表、诊断、maxValues、warnings/errors 条数的数值投影，');
    lines.push('对 `JSON.stringify` 文本取 sha256（无舍入、无 `Math.pow`）。文案/标签变化不计入。');
    lines.push('');
    if (differing.length > 0) {
        lines.push('## 有差异的场景');
        lines.push('');
        lines.push('| 场景 | 模型 | 最大相对偏差 | 主要差异路径 |');
        lines.push('| --- | --- | --- | --- |');
        for (const item of differing) {
            const paths = item.paths
                .slice(0, 3)
                .map(path => `\`${path.path}\` (${summarize(path)})`)
                .join('<br>');
            lines.push(`| \`${item.id}\` | \`${item.model}\` | ${item.worst} | ${paths || '—'} |`);
        }
        lines.push('');
    }
    const same = identical.sort();
    lines.push('<details><summary>逐点一致的场景（' + same.length + ' 个）</summary>');
    lines.push('');
    lines.push(same.map(id => `\`${id}\``).join('、'));
    lines.push('');
    lines.push('</details>');
    lines.push('');
    writeFileSync(outPath, `${lines.join('\n')}\n`);
    console.log(`一致 ${identical.length} / 差异 ${differing.length}（${ids.length} 场景）→ ${outPath}`);
    for (const item of differing) console.log(`  · ${item.id} (${item.model}) worst=${item.worst}`);
}

const args = process.argv.slice(2);
if (args[0] === '--dump') {
    const result = await dump();
    writeFileSync(args[1] ?? 'scene-snapshot.json', `${JSON.stringify(result)}\n`);
    console.error(`已导出 ${result.total} 个场景（Node ${result.node}）→ ${args[1]}`);
} else if (args[0] === '--compare') {
    compare(args[1]!, args[2]!, args[3] ?? 'scene-diff.md');
} else {
    console.error('用法：--dump <out.json> | --compare <base.json> <head.json> <out.md>');
    process.exit(1);
}
