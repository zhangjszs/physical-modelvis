/**
 * WP08 最终能力矩阵 (引擎 + 播放计划真源, 与 WP02/WP03 同口径)
 *
 * 对 123 个场景用默认参数跑真实链路 buildProblem → solveProblem → SimulationResult,
 * 再用 resolvePlaybackPlan 解析唯一时间轴, 输出每场景的
 * planKind / axisKind / durationS / sampleCount / stepS / 六项能力 / 求解错误。
 *
 * 用法: npx tsx scripts/wp08-capability-matrix.mts --out /tmp/wp08-audit
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadAllScenes } from '../visualization/src/scenes/sceneRegistry';
import { runSceneSimulation } from '../visualization/src/adapters/physicsCoreAdapter';
import { resolvePlaybackPlan } from '../visualization/src/scientific/playbackPlan';
import { SCENE_CATEGORIES } from '../visualization/src/scenes/categories';
import { SCENE_TO_MODULE } from '../visualization/src/components/simulation3d/rigs/index';

const argv = process.argv.slice(2);
const outArg = argv.indexOf('--out');
const OUT = path.resolve(process.cwd(), outArg >= 0 && argv[outArg + 1] ? argv[outArg + 1] : '/tmp/wp08-audit');

async function main() {
    const scenes = await loadAllScenes();
    const domainOf: Record<string, string> = {};
    for (const c of SCENE_CATEGORIES) for (const id of c.ids) domainOf[id] = c.label;
    const rows = [];
    for (const scene of scenes) {
        const defaults: Record<string, number> = {};
        for (const p of scene.parameters) defaults[p.name] = p.default;
        const { result, error } = runSceneSimulation(scene, defaults);
        let plan = null;
        let planError = null;
        if (result) {
            try {
                plan = resolvePlaybackPlan(result, { currentScene: scene.id, parameters: defaults });
            } catch (e) {
                planError = String(e);
            }
        }
        const samples = plan?.sampleTimesS ?? [];
        const stepS = samples.length >= 2 ? samples[1] - samples[0] : 0;
        rows.push({
            sceneId: scene.id,
            name: scene.name,
            domain: domainOf[scene.id] ?? '',
            model: scene.model,
            hasRig: Boolean(SCENE_TO_MODULE[scene.id]),
            rigModule: SCENE_TO_MODULE[scene.id] ?? null,
            hasTrajectory: scene.hasTrajectory ?? null,
            paramCount: scene.parameters.length,
            planKind: plan?.kind ?? null,
            axisKind: plan?.axisKind ?? null,
            durationS: plan?.durationS ?? 0,
            sampleCount: samples.length,
            stepS,
            playable: Boolean(plan?.playable),
            capabilities: plan?.capabilities ?? null,
            solveError: error ?? null,
            planError
        });
    }
    const count = (f: (r: (typeof rows)[number]) => string) =>
        rows.reduce<Record<string, number>>((acc, r) => {
            const k = f(r);
            acc[k] = (acc[k] ?? 0) + 1;
            return acc;
        }, {});
    const summary = {
        scenes: rows.length,
        byPlanKind: count(r => r.planKind ?? 'null'),
        byAxisKind: count(r => r.axisKind ?? 'null'),
        byRig: count(r => (r.hasRig ? 'rig' : 'no-rig')),
        solveErrors: rows.filter(r => r.solveError).length,
        planErrors: rows.filter(r => r.planError).length,
        playable: rows.filter(r => r.playable).length,
        nonFiniteDuration: rows.filter(r => !Number.isFinite(r.durationS)).length
    };
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'final-capability-matrix.json'), JSON.stringify({ generatedAt: new Date().toISOString(), summary, rows }, null, 1));
    const head = [
        'sceneId',
        'domain',
        'model',
        'hasRig',
        'rigModule',
        'planKind',
        'axisKind',
        'durationS',
        'sampleCount',
        'stepS',
        'playable',
        'playback',
        'pause',
        'step',
        'timeline',
        'paramSweep',
        'reset',
        'solveError'
    ];
    const yn = v => (v ? 'yes' : 'no');
    const csv = [
        head.join(','),
        ...rows.map(r =>
            [
                r.sceneId,
                r.domain,
                r.model,
                yn(r.hasRig),
                r.rigModule ?? '',
                r.planKind ?? '',
                r.axisKind ?? '',
                Number(r.durationS ?? 0).toFixed(6),
                r.sampleCount,
                Number(r.stepS ?? 0).toFixed(6),
                yn(r.playable),
                yn(r.capabilities?.supportsPlayback),
                yn(r.capabilities?.supportsPause),
                yn(r.capabilities?.supportsStep),
                yn(r.capabilities?.supportsTimeline),
                yn(r.capabilities?.supportsParameterSweep),
                yn(r.capabilities?.supportsReset),
                r.solveError ? 'yes' : 'no'
            ]
                .map(v => (String(v).includes(',') ? `"${String(v).replace(/"/g, '""')}"` : v))
                .join(',')
        )
    ].join('\n');
    fs.writeFileSync(path.join(OUT, 'final-capability-matrix.csv'), csv);
    console.log('[capability]', JSON.stringify(summary));
}

main().catch(e => {
    console.error('[capability] 失败:', e);
    process.exit(1);
});
