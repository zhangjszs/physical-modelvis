/** 123 场景时间语义 + 六项能力矩阵（复审重建，用当前构建的源码直接推导）。 */
import fs from 'node:fs';
import {
    loadAllScenes,
    getDefaultParams
} from '/tmp/stage1-review2/repo/visualization/src/scenes/sceneRegistry.ts';
import { runSceneSimulation } from '/tmp/stage1-review2/repo/visualization/src/adapters/physicsCoreAdapter.ts';
import { resolvePlaybackPlan } from '/tmp/stage1-review2/repo/visualization/src/scientific/playbackPlan.ts';
import {
    getTotalDuration,
    configuredDemoDuration
} from '/tmp/stage1-review2/repo/visualization/src/utils/frameUtils.ts';

async function main() {
    const scenes = await loadAllScenes();
    const rows: Array<Record<string, unknown>> = [];
    for (const scene of scenes) {
        const params = getDefaultParams(scene.id);
        const { result, error } = runSceneSimulation(scene, params);
        if (!result) {
            rows.push({ id: scene.id, name: scene.name, error: error ?? 'no result' });
            continue;
        }
        const plan = resolvePlaybackPlan(result, { currentScene: scene.id, parameters: params });
        const engineTotal = getTotalDuration(result.trajectories);
        const demo = configuredDemoDuration({ currentScene: scene.id, parameters: params });
        rows.push({
            id: scene.id,
            name: scene.name,
            model: result.meta?.model,
            engineTotal: Number(engineTotal.toFixed(6)),
            demoDuration: demo ?? null,
            kind: plan.kind,
            axisKind: plan.axisKind,
            durationS: Number(plan.durationS.toFixed(6)),
            stepS: plan.sampleTimesS.length > 1 ? Number((plan.sampleTimesS[1] - plan.sampleTimesS[0]).toFixed(9)) : 0,
            samples: plan.sampleTimesS.length,
            playable: plan.playable,
            capabilities: plan.capabilities,
            hasRig: scene.hasRig ?? null
        });
    }
    fs.writeFileSync(
        '/workspace/physical-modelvis-8wowb7yy/review-stage1-ext/data/plan-matrix.json',
        JSON.stringify(rows, null, 1)
    );
    const count = (k: string) => {
        const m: Record<string, number> = {};
        for (const r of rows) {
            const v = String(r[k]);
            m[v] = (m[v] ?? 0) + 1;
        }
        return m;
    };
    console.log('scenes', rows.length, 'kinds', JSON.stringify(count('kind')), 'axis', JSON.stringify(count('axisKind')));
    console.log('capability true counts', JSON.stringify(count('capabilities')));
    const capCount: Record<string, number> = {};
    for (const r of rows) {
        const c = r.capabilities as Record<string, boolean> | undefined;
        if (!c) continue;
        for (const [k, v] of Object.entries(c)) if (v) capCount[k] = (capCount[k] ?? 0) + 1;
    }
    console.log('capabilities true:', JSON.stringify(capCount));
    const errors = rows.filter(r => r.error);
    console.log('errors', errors.length, JSON.stringify(errors.slice(0, 5)));
    const mismatch = rows.filter(
        r => r.playable && Math.abs(Number(r.durationS) - Number(r.engineTotal)) > 1e-6 && r.axisKind === 'physical'
    );
    console.log('physical-but-not-engine-total', mismatch.length, JSON.stringify(mismatch.map(r => r.id)));
    const demo = rows.filter(r => r.axisKind === 'demonstration');
    console.log('demonstration', demo.length, JSON.stringify(demo.map(r => [r.id, r.durationS])));
    const none = rows.filter(r => r.axisKind === 'none');
    console.log('none', none.length, JSON.stringify(none.map(r => r.id)));
    const alpha = rows.find(r => r.id === 'alpha-scattering');
    console.log('alpha row', JSON.stringify(alpha));
    const zero = rows.filter(r => r.playable && !(Number(r.stepS) > 0) && r.samples > 1);
    console.log('playable-but-zero-step', zero.length, JSON.stringify(zero.map(r => r.id)));
}
main();
