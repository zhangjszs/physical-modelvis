/** 123 场景时间语义矩阵: 引擎时长 / 演示时长 / 播放计划 (kind, duration, axisKind, 采样数)。 */
import fs from 'node:fs';
import { loadAllScenes, getDefaultParams } from '../repo/visualization/src/scenes/sceneRegistry.ts';
import { runSceneSimulation } from '../repo/visualization/src/adapters/physicsCoreAdapter.ts';
import { resolvePlaybackPlan } from '../repo/visualization/src/scientific/playbackPlan.ts';
import { getTotalDuration, configuredDemoDuration } from '../repo/visualization/src/utils/frameUtils.ts';
import { resolveScenePlaybackMode } from '../repo/visualization/src/scientific/playbackRegistry.ts';

async function main() {
const scenes = await loadAllScenes();
const rows: unknown[] = [];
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
    const mode = resolveScenePlaybackMode(scene.id, result.meta?.model, plan, {
        pendulum: true,
        collision: true,
        projectile: true
    });
    rows.push({
        id: scene.id,
        name: scene.name,
        model: result.meta?.model,
        engineTotal: Number(engineTotal.toFixed(6)),
        demoDuration: demo ?? null,
        kind: plan.kind,
        axisKind: plan.axisKind,
        durationS: Number(plan.durationS.toFixed(6)),
        samples: plan.sampleTimesS.length,
        playable: plan.playable,
        mode,
        mode3d: scene.hasRig ?? null
    });
}
fs.writeFileSync('/workspace/physical-modelvis-8wowb7yy/review-stage1/data/plan-matrix.json', JSON.stringify(rows, null, 1));
const count = (k: string) => {
    const m: Record<string, number> = {};
    for (const r of rows as Array<Record<string, unknown>>) {
        const v = String(r[k]);
        m[v] = (m[v] ?? 0) + 1;
    }
    return m;
};
console.log('scenes', rows.length, 'kinds', count('kind'), 'axis', count('axisKind'), 'modes', count('mode'));
const bad = (rows as Array<Record<string, unknown>>).filter(r => r.error);
console.log('errors', bad.length, JSON.stringify(bad.slice(0, 5)));
const mismatch = (rows as Array<Record<string, unknown>>).filter(
    r => r.playable && Math.abs(Number(r.durationS) - Number(r.engineTotal)) > 1e-6 && r.axisKind === 'physical'
);
console.log('physical-but-not-engine-total', mismatch.length, JSON.stringify(mismatch.slice(0, 8)));
}
main();
