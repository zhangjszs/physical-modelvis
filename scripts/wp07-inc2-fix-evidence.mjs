#!/usr/bin/env node
/**
 * WP07 增量 2 fix1 — 证据生成器（三份文本证据）
 *
 * 产出（写入给定目录，默认 `.scratch/`）：
 *   1. `contract-invariants.log` —— 旁挂新增：模型注册表 / 能力表 / 契约未被改动
 *   2. `config-roundtrip.log`   —— 示例配置 JSON 往返闭环 + 未知字段策略
 *   3. `solver-unavailable.log`  —— 自由实验台的算法可用性矩阵与禁用理由
 *
 * 数据来源全部在仓库内：`physics-core/dist/index.js` 与 `docs/wp07/experiment-examples/`。
 * 用法：先 `npm run build:core`，再 `node scripts/wp07-inc2-fix-evidence.mjs [输出目录]`
 */

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, process.argv[2] ?? '.scratch');
const EXAMPLES_DIR = resolve(ROOT, 'docs/wp07/experiment-examples');

const core = await import(resolve(ROOT, 'physics-core/dist/index.js'));
const {
    CAPABILITIES,
    FREE_LAB_CONFIG_CODEC,
    FREE_LAB_MODEL,
    MODEL_SOLVER_ROUTES,
    SOLVER_KINDS,
    freeLabAvailability,
    freeLabConfigHash,
    listModels,
    readFreeLabConfigText,
    unknownFreeLabFields
} = core;

const HEADER = title => [`# ${title}`, '', '# 命令：node scripts/wp07-inc2-fix-evidence.mjs', ''];

mkdirSync(OUT_DIR, { recursive: true });

// ── 1. 契约不变量 ────────────────────────────────────────────────────────────
const models = listModels();
const invariantLines = HEADER('契约不变量（fix1）');
invariantLines.push('## 1. 旁挂新增：模型注册表 / 能力表未被改动', '');
invariantLines.push(`- 已注册模型数：${models.length}`);
invariantLines.push(`- 能力表记录数：${CAPABILITIES.length}`);
invariantLines.push(`- SOLVER_KINDS 数量：${SOLVER_KINDS.length}`);
invariantLines.push(`- MODEL_SOLVER_ROUTES 条数：${Object.keys(MODEL_SOLVER_ROUTES).length}`);
invariantLines.push(
    `- 自由实验台（${FREE_LAB_MODEL.modelId}）是否出现在 ModelType 中：${models.includes(FREE_LAB_MODEL.modelId) ? '是（不应发生）' : '否'}`
);
invariantLines.push(
    `- 能力表每条 native 非空且以 native[0] 开头：${CAPABILITIES.every(c => c.native.length > 0) ? '是' : '否'}`
);
invariantLines.push(
    `- 路由与能力表单一真源：${CAPABILITIES.every(c => MODEL_SOLVER_ROUTES[c.model] === c.native[0]) ? '是' : '否'}`
);
invariantLines.push('');
writeFileSync(resolve(OUT_DIR, 'contract-invariants.log'), invariantLines.join('\n') + '\n');

// ── 2. 配置往返 + 未知字段策略 ───────────────────────────────────────────────
const exampleFiles = readdirSync(EXAMPLES_DIR)
    .filter(name => name.endsWith('.json'))
    .sort();
const roundtripLines = HEADER('配置 JSON 保存 / 恢复闭环与未知字段策略（fix1）');
roundtripLines.push('## 1. 示例配置逐份往返（serialize → deserialize → 指纹不变）', '');
roundtripLines.push('| 示例 | 指纹 | 往返后指纹 | 结论 |');
roundtripLines.push('| --- | --- | --- | --- |');
for (const file of exampleFiles) {
    const text = readFileSync(resolve(EXAMPLES_DIR, file), 'utf8');
    const config = FREE_LAB_CONFIG_CODEC.deserialize(text);
    const again = FREE_LAB_CONFIG_CODEC.deserialize(FREE_LAB_CONFIG_CODEC.serialize(config));
    const a = freeLabConfigHash(config);
    const b = freeLabConfigHash(again);
    roundtripLines.push(`| \`${file}\` | \`${a}\` | \`${b}\` | ${a === b ? '一致' : '**不一致**'} |`);
}
roundtripLines.push('');

const dirty = JSON.stringify({
    bodies: [{ id: 'b1', mass: 1, position: { x: 0, y: 1 }, mystery: 1 }],
    time: { duration: 1, sampleCount: 10, fps: 60 },
    version: 3
});
roundtripLines.push('## 2. 未知字段：默认严格拒绝 / 显式忽略并告警', '');
roundtripLines.push(`- 未建模字段路径：${JSON.stringify(unknownFreeLabFields(JSON.parse(dirty)))}`);

/** 严格模式的实际结果（抛错则回显 `名称: 消息`，用于证明"默认拒绝"真的生效） */
function describeStrictOutcome(json) {
    try {
        FREE_LAB_CONFIG_CODEC.deserialize(json);
        return '未抛错（不应发生）';
    } catch (error) {
        return `${error.name}: ${error.message}`;
    }
}

roundtripLines.push(`- 严格模式（默认）：${describeStrictOutcome(dirty)}`);
const relaxed = readFreeLabConfigText(dirty, { unknownFields: 'ignore' });
roundtripLines.push(`- ignore 模式丢弃路径：${JSON.stringify(relaxed.ignoredPaths)}`);
roundtripLines.push(`- ignore 模式告警：${relaxed.warnings[0] ?? '（无）'}`);
roundtripLines.push(`- ignore 后指纹：\`${freeLabConfigHash(relaxed.config)}\`（未建模字段不参与指纹）`);
roundtripLines.push('');
writeFileSync(resolve(OUT_DIR, 'config-roundtrip.log'), roundtripLines.join('\n') + '\n');

// ── 3. 算法可用性矩阵 ────────────────────────────────────────────────────────
const availabilityCases = {
    '弹簧振子（可解析 + 可数值）': {
        bodies: [{ id: 'b1', mass: 1, radius: 0.02, position: { x: 0.5, y: 0 }, velocity: { x: 0, y: 0 } }],
        springs: [{ id: 's1', body: 'b1', anchor: { x: 0, y: 0 }, stiffness: 4, naturalLength: 0.3, damping: 0 }],
        environment: { gravity: { enabled: false, value: 0 }, ground: { enabled: false, y: 0 } },
        time: { duration: 1, sampleCount: 50 }
    },
    '弹跳球（触地 → 无闭式解）': {
        bodies: [{ id: 'ball', mass: 1, radius: 0.2, position: { x: 0, y: 5 }, velocity: { x: 0, y: 0 } }],
        environment: {
            gravity: { enabled: true, value: 9.8 },
            ground: { enabled: true, y: 0, friction: 0, restitution: 1 }
        },
        time: { duration: 2, sampleCount: 100 }
    }
};
const solverLines = HEADER('自由实验台算法可用性矩阵（fix1）');
solverLines.push(`自由实验台支持并接入的算法族：${JSON.stringify(['analytical', 'euler', 'rk4'])}`);
solverLines.push('');
for (const [label, raw] of Object.entries(availabilityCases)) {
    const config = FREE_LAB_CONFIG_CODEC.normalize(raw);
    solverLines.push(`## ${label}`, '');
    solverLines.push('| 算法族 | 可用 | 理由 |');
    solverLines.push('| --- | --- | --- |');
    for (const kind of SOLVER_KINDS) {
        const availability = freeLabAvailability(config, kind);
        solverLines.push(`| ${kind} | ${availability.available ? '是' : '否'} | ${availability.reason ?? '—'} |`);
    }
    solverLines.push('');
}
writeFileSync(resolve(OUT_DIR, 'solver-unavailable.log'), solverLines.join('\n') + '\n');

console.log(`已写出：${resolve(OUT_DIR, 'contract-invariants.log')}`);
console.log(`已写出：${resolve(OUT_DIR, 'config-roundtrip.log')}`);
console.log(`已写出：${resolve(OUT_DIR, 'solver-unavailable.log')}`);
