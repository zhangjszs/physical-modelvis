import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const visualization = join(root, 'visualization');
const requireFromViz = createRequire(join(visualization, 'package.json'));
const vite = join(dirname(requireFromViz.resolve('vite/package.json')), 'bin', 'vite.js');
const flags = ['VITE_PENDULUM_TIMELINE', 'VITE_PROJECTILE_TIMELINE', 'VITE_COLLISION_TIMELINE'];

function run(args, cwd, env, label) {
    const result = spawnSync(process.execPath, args, { cwd, env, encoding: 'utf8' });
    const output = (result.stdout ?? '') + (result.stderr ?? '');
    if (result.error || result.status !== 0) {
        throw new Error(`${label}: ${result.error ?? result.signal ?? 'exit ' + result.status}\n${output}`);
    }
    return output;
}

const distRoot = mkdtempSync(join(tmpdir(), 'physvis-playback-rollback-'));
try {
    for (const flag of flags) {
        const env = { ...process.env, VITE_BASE_PATH: '/physical-modelvis/' };
        for (const key of flags) delete env[key];
        delete env.BUNDLE_BUDGET_KB;
        env[flag] = 'off';

        const dist = join(distRoot, flag);
        const build = run([vite, 'build', '--outDir', dist], visualization, env, flag);
        const boundary = build.match(/录制源依赖门禁通过：\d+ 个可达模块，无 physics-core 运行时依赖。/);
        assert.ok(boundary, `${flag}: 录制源依赖门禁未执行\n${build}`);
        const budget = run(
            [join(root, 'scripts/check-bundle-size.mjs'), '--dist', dist],
            root,
            env,
            `${flag} 包体检查`
        );
        console.log(`${flag}=off：生产构建退出 0；${boundary[0]}`);
        console.log(
            budget
                .split('\n')
                .filter(line => /合计:|GraphPanel-|懒 chunk 体积检查通过/.test(line))
                .join('\n')
        );
    }
} finally {
    rmSync(distRoot, { recursive: true, force: true });
}
