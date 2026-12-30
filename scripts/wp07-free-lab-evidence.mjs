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

// ─────────────────────────────────────────────────────────────────────────────
// 边界证据（fix1）：① Euler vs RK4 在事件主导配置上的逐点差；② e=1 弹跳的能量漂移
// ─────────────────────────────────────────────────────────────────────────────

/** 浮点 ulp 距离（同号比较；用于"只差机器精度"的可复核度量） */
function ulpDistance(a, b) {
    if (a === b) return 0;
    const buffer = new DataView(new ArrayBuffer(8));
    const bits = value => {
        buffer.setFloat64(0, value);
        return buffer.getBigInt64(0);
    };
    let diff = bits(a) - bits(b);
    if (diff < 0n) diff = -diff;
    return Number(diff);
}

/** ① 事件主导配置：同一 substeps 下 Euler 与 RK4 的逐点差 */
const frictionConfig = FREE_LAB_CONFIG_CODEC.deserialize(
    readFileSync(resolve(ROOT, 'docs/wp07/experiment-examples/friction-slide.json'), 'utf8')
);
const frictionEuler = runFreeLab(frictionConfig, { solver: 'euler', timestamp: '1970-01-01T00:00:00.000Z' });
const frictionRk4 = runFreeLab(frictionConfig, { solver: 'rk4', timestamp: '1970-01-01T00:00:00.000Z' });
const eulerPoints = frictionEuler.tracks[0].points;
const rk4Points = frictionRk4.tracks[0].points;
let firstDiffIndex = -1;
let differingPoints = 0;
let maxAbsDiff = 0;
let maxUlp = 0;
for (let i = 0; i < eulerPoints.length; i++) {
    let ulp = 0;
    for (const [p, q] of [
        [eulerPoints[i].position.x, rk4Points[i].position.x],
        [eulerPoints[i].position.y, rk4Points[i].position.y],
        [eulerPoints[i].velocity.x, rk4Points[i].velocity.x],
        [eulerPoints[i].velocity.y, rk4Points[i].velocity.y]
    ]) {
        maxAbsDiff = Math.max(maxAbsDiff, Math.abs(p - q));
        ulp = Math.max(ulp, ulpDistance(p, q));
    }
    if (ulp > 0) {
        differingPoints += 1;
        if (firstDiffIndex < 0) firstDiffIndex = i;
        maxUlp = Math.max(maxUlp, ulp);
    }
}

/** ② e=1 弹跳：能量漂移随 substeps 的变化（含"不单调"的实测点） */
const bounceConfig = FREE_LAB_CONFIG_CODEC.normalize({
    title: '完全弹性弹跳（e = 1）',
    bodies: [{ id: 'ball', mass: 1, radius: 0.2, position: { x: 0, y: 5 }, velocity: { x: 0, y: 0 } }],
    environment: {
        gravity: { enabled: true, value: 9.8 },
        ground: { enabled: true, y: 0, friction: 0, restitution: 1 }
    },
    collisions: { enabled: false, restitution: 0 },
    time: { duration: 4, sampleCount: 400 }
});
const bounceRows = [];
for (const solver of ['euler', 'rk4']) {
    for (const level of SUBSTEPS) {
        const result = runFreeLab(bounceConfig, { solver, substeps: level, timestamp: '1970-01-01T00:00:00.000Z' });
        const energy = result.diagnostics.conservedQuantities.find(quantity => quantity.name === '系统总机械能');
        bounceRows.push({
            solver,
            substeps: level,
            stepSize: result.meta.dt / level,
            maxDrift: result.diagnostics.energy.maxDrift,
            finalEnergy: result.diagnostics.energy.final,
            conserved: energy.conserved,
            tolerance: energy.tolerance,
            contactEvents: result.events.filter(event => event.kind === 'ground-contact').length,
            warned: result.warnings.some(warning => warning.includes('机械能漂移'))
        });
    }
}

const boundaries = {
    eulerVsRk4: {
        case: 'friction-slide',
        configHash: frictionEuler.meta.configHash,
        points: eulerPoints.length,
        firstDiffIndex,
        differingPoints,
        maxAbsDiff,
        maxUlp,
        note: '同一配置、同一 substeps=1；最大位置误差见 free-lab-convergence.json'
    },
    bounce: {
        initialEnergy: 1 * 9.8 * 5,
        rows: bounceRows
    }
};
writeFileSync(resolve(OUT_DIR, 'free-lab-boundaries.json'), JSON.stringify(boundaries, null, 4) + '\n');

const boundaryLines = [];
boundaryLines.push('# 自由实验台边界证据（fix1）', '');
boundaryLines.push(`生成命令：\`node scripts/wp07-free-lab-evidence.mjs\`（Node ${process.version}）`, '');
boundaryLines.push('## ① 事件主导配置：Euler 与 RK4 的逐点差（不是"逐位相同"）', '');
boundaryLines.push(
    `配置：\`friction-slide.json\`（指纹 \`${boundaries.eulerVsRk4.configHash}\`），采样点 ${eulerPoints.length}`
);
boundaryLines.push('');
boundaryLines.push('| 指标 | 实测值 |');
boundaryLines.push('| --- | --- |');
boundaryLines.push(`| 首个差异点索引 | ${firstDiffIndex} |`);
boundaryLines.push(`| 有差异的采样点数 | ${differingPoints} / ${eulerPoints.length} |`);
boundaryLines.push(`| 最大绝对差 | ${maxAbsDiff.toExponential(3)} |`);
boundaryLines.push(`| 最大 ulp 距离 | ${maxUlp} |`);
boundaryLines.push('');
boundaryLines.push('## ② e = 1 弹跳：能量漂移（O(h) 量级，但不单调）', '');
boundaryLines.push('初值来自手算：`E₀ = m·g·y₀ = 1 × 9.8 × 5 = 49 J`。');
boundaryLines.push('');
boundaryLines.push(
    '| 算法 | substeps | 步长 h (s) | 最大能量漂移 (J) | 末态能量 (J) | conserved | 触地事件数 | 有告警 |'
);
boundaryLines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
for (const row of bounceRows) {
    boundaryLines.push(
        `| ${row.solver} | ${row.substeps} | ${row.stepSize.toExponential(3)} | ${row.maxDrift.toExponential(3)} | ` +
            `${row.finalEnergy.toExponential(6)} | ${row.conserved} | ${row.contactEvents} | ${row.warned ? '是' : '否'} |`
    );
}
boundaryLines.push('');
boundaryLines.push(
    '结论：漂移量级是 O(h)，但相邻档之间**不保证单调下降**（相位对齐会造成抖动），故 UI 与文档都不承诺"加密一定更准"。'
);
writeFileSync(resolve(OUT_DIR, 'free-lab-boundaries.md'), boundaryLines.join('\n') + '\n');

console.log(`已写出：${resolve(OUT_DIR, 'free-lab-boundaries.json')}`);
console.log(`已写出：${resolve(OUT_DIR, 'free-lab-boundaries.md')}`);
console.log(
    `边界实测：Euler vs RK4 首差索引 ${firstDiffIndex}、${differingPoints}/${eulerPoints.length} 点不同、最大 ${maxAbsDiff.toExponential(3)}（${maxUlp} ulp）`
);
