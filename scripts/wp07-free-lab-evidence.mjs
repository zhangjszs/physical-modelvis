#!/usr/bin/env node
/**
 * WP07 增量 2 — 自由实验台误差对比证据生成器
 *
 * 数据来源（全部在仓库内，无外部依赖）：
 *   1. `physics-core/dist/index.js` —— 求解器 / 配置层 / 误差对比 API（先 `npm run build:core`）
 *   2. `docs/wp07/experiment-examples/*.json` —— 示例配置（同一份 JSON 既进文档也进证据）
 *
 * 产出（默认写入 `.scratch/`）：
 *   - `free-lab-convergence.json`：逐（算法, substeps）误差与实测收敛阶
 *   - `free-lab-convergence.md`  ：可直接贴进报告的表格
 *
 * 用法：
 *   node scripts/wp07-free-lab-evidence.mjs [输出目录]
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT, process.argv[2] ?? '.scratch');

const core = await import(resolve(ROOT, 'physics-core/dist/index.js'));
const { FREE_LAB_CONFIG_CODEC, compareSolvers, runFreeLab } = core;

const CASES = [
    { name: 'spring-oscillator', file: 'spring-oscillator.json', description: '弹簧振子（无阻尼，ω = 2 rad/s）' },
    { name: 'damped-oscillation', file: 'damped-oscillation.json', description: '阻尼振动（γ = 0.2 s⁻¹）' },
    { name: 'projectile', file: 'projectile.json', description: '抛体（常加速度）' },
    { name: 'friction-slide', file: 'friction-slide.json', description: '摩擦滑行（a = −μg）' }
];

const SUBSTEPS = [1, 2, 4, 8, 16];
const results = [];

for (const item of CASES) {
    const text = readFileSync(resolve(ROOT, 'docs/wp07/experiment-examples', item.file), 'utf8');
    const config = FREE_LAB_CONFIG_CODEC.deserialize(text);
    const reference = runFreeLab(config, { solver: 'analytical', timestamp: '1970-01-01T00:00:00.000Z' });
    const comparison = compareSolvers(config, { substeps: SUBSTEPS, timestamp: '1970-01-01T00:00:00.000Z' });
    results.push({
        name: item.name,
        description: item.description,
        configHash: reference.meta.configHash,
        sampleCount: reference.meta.sampleCount + 1,
        branch: comparison.reference.branch,
        referenceDescription: comparison.reference.description,
        cases: comparison.cases,
        ranking: comparison.ranking,
        convergence: comparison.convergence
    });
    console.log(
        `[${item.name}] 参考分支 ${comparison.reference.branch}；` +
            `euler@1 = ${comparison.cases.find(c => c.solver === 'euler' && c.substeps === 1)?.maxPositionError.toExponential(3)}；` +
            `rk4@1 = ${comparison.cases.find(c => c.solver === 'rk4' && c.substeps === 1)?.maxPositionError.toExponential(3)}`
    );
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(
    resolve(OUT_DIR, 'free-lab-convergence.json'),
    JSON.stringify({ substeps: SUBSTEPS, results }, null, 4) + '\n'
);

const lines = [];
lines.push('# 自由实验台误差对比（实测）', '');
lines.push(`生成命令：\`node scripts/wp07-free-lab-evidence.mjs\`（Node ${process.version}）`, '');
lines.push('参考解 = 解析闭式解；误差为逐采样点位置欧氏距离；`阶` = log₂(e_prev/e_cur)。', '');
for (const item of results) {
    lines.push(`## ${item.description}`, '');
    lines.push(`- 配置指纹：\`${item.configHash}\``);
    lines.push(`- 采样点数：${item.sampleCount}`);
    lines.push(`- 解析分支：\`${item.branch}\` — ${item.referenceDescription}`);
    lines.push('');
    lines.push(
        '| 算法 | substeps | 步长 h (s) | 最大位置误差 (m) | RMS 位置误差 (m) | 末点误差 (m) | 最大速率误差 (m/s) | 最大能量误差 (J) | 实测阶 |'
    );
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const item2 of item.cases) {
        lines.push(
            `| ${item2.solver} | ${item2.substeps} | ${item2.stepSize.toExponential(3)} | ${item2.maxPositionError.toExponential(3)} | ` +
                `${item2.rmsPositionError.toExponential(3)} | ${item2.finalPositionError.toExponential(3)} | ` +
                `${item2.maxSpeedError.toExponential(3)} | ${item2.maxEnergyError.toExponential(3)} | ` +
                `${item2.observedOrder === null ? '—' : item2.observedOrder.toFixed(3)} |`
        );
    }
    lines.push('');
    lines.push(`最粗档排序：${item.ranking.map(entry => `${entry.rank}. ${entry.solver}`).join('，')}`);
    lines.push('');
}
writeFileSync(resolve(OUT_DIR, 'free-lab-convergence.md'), lines.join('\n') + '\n');

console.log(`\n已写出：${resolve(OUT_DIR, 'free-lab-convergence.json')}`);
console.log(`已写出：${resolve(OUT_DIR, 'free-lab-convergence.md')}`);
