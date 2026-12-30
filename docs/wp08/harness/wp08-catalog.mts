/**
 * WP08 审计目录生成器 (与 WP01 采集口径同构)
 *
 * 从仓库真实场景注册表读取 123 个场景的声明参数 (名称/单位/默认值/范围/步长)
 * 与 3D rig 归属, 落盘 data/catalog.json, 供 audit 采集器与聚合器比对。
 * 只读: 不写业务源码, 只写审计目录。
 *
 * 用法: npx tsx scripts/wp08-catalog.mts --out /tmp/wp08-audit
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { loadAllScenes } from '../visualization/src/scenes/sceneRegistry';
import { SCENE_TO_MODULE } from '../visualization/src/components/simulation3d/rigs/index';
import { SCENE_CATEGORIES } from '../visualization/src/scenes/categories';
import { CLASSROOM_SCRIPTS } from '../visualization/src/scenes/classroomScripts';

const argv = process.argv.slice(2);
const outArg = argv.indexOf('--out');
const OUT = path.resolve(process.cwd(), outArg >= 0 && argv[outArg + 1] ? argv[outArg + 1] : '/tmp/wp08-audit');

const commit = execSync('git rev-parse HEAD').toString().trim();
const dirty = execSync('git status --porcelain | wc -l').toString().trim();
const patchSha = process.env.WP08_PATCH_SHA ?? '';

async function main() {
    const scenes = await loadAllScenes();
    const domainOf: Record<string, string> = {};
    for (const c of SCENE_CATEGORIES) for (const id of c.ids) domainOf[id] = c.label;

    const rows = scenes.map(s => ({
        id: s.id,
        name: s.name,
        model: s.model,
        domain: domainOf[s.id] ?? '',
        hasRig: Boolean(SCENE_TO_MODULE[s.id]),
        rigModule: SCENE_TO_MODULE[s.id] ?? null,
        hasTrajectory: s.hasTrajectory ?? null,
        liveUpdate: s.liveUpdate ?? null,
        params: s.parameters.map(p => ({
            name: p.name,
            label: p.label,
            unit: p.unit ?? '',
            default: p.default,
            min: p.min,
            max: p.max,
            step: p.step ?? null
        }))
    }));

    const catalog = {
        generatedAt: new Date().toISOString(),
        base: process.env.AUDIT_BASE ?? 'http://127.0.0.1:4321/',
        commit,
        trackedDirtyFiles: Number(dirty),
        patchSha256: patchSha,
        count: rows.length,
        categories: SCENE_CATEGORIES.map(c => ({ label: c.label, count: c.ids.length })),
        scenes: rows
    };
    fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
    fs.writeFileSync(path.join(OUT, 'data/catalog.json'), JSON.stringify(catalog, null, 1));
    // 聚合器所需的领域/精讲上下文 (WP01 用 /tmp/wp01/categories.json, 这里改为从仓库源码直出)
    fs.writeFileSync(
        path.join(OUT, 'data/context.json'),
        JSON.stringify(
            {
                categories: SCENE_CATEGORIES,
                classroom: Object.keys(CLASSROOM_SCRIPTS)
            },
            null,
            1
        )
    );
    const withRig = rows.filter(r => r.hasRig).length;
    const catSum = SCENE_CATEGORIES.reduce((n, c) => n + c.ids.length, 0);
    const missing = SCENE_CATEGORIES.flatMap(c => c.ids).filter(id => !rows.some(r => r.id === id));
    console.log(
        `[catalog] scenes=${rows.length} rig=${withRig} categories=${SCENE_CATEGORIES.length} (ids=${catSum}) uncategorized=${
            rows.filter(r => !r.domain).length
        } missingFromRegistry=${missing.length}`
    );
    console.log(`[catalog] commit=${commit} dirtyFiles=${dirty} → ${path.join(OUT, 'data/catalog.json')}`);
}

main().catch(e => {
    console.error('[catalog] 失败:', e);
    process.exit(1);
});
