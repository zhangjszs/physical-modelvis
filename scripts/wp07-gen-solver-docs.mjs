#!/usr/bin/env node
/**
 * WP07 求解器文档生成器 — 从能力表（单一真源）生成迁移清单与能力表。
 *
 * 数据来源（全部在仓库内，无外部依赖）：
 *   1. physics-core/dist/solver/capabilities.js  —— 能力表 / 路由 / 禁用理由（先 `npm run build:core`）
 *   2. docs/wp07/model-solver-audit.json         —— 逐模型源码审计（行号证据）
 *   3. visualization/tests/accuracy/fixtures/wp07-solver-golden.json —— 场景覆盖数
 *
 * 用法：
 *   node scripts/wp07-gen-solver-docs.mjs           生成/覆盖两份文档
 *   node scripts/wp07-gen-solver-docs.mjs --check   只比对，发现漂移退出码 1
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const KIND_ORDER = ['analytical', 'boris', 'euler', 'rk4', 'adaptive', 'symplectic', 'verlet', 'discrete-event'];
const KIND_LABEL = {
    analytical: '解析解',
    boris: 'Boris',
    euler: 'Euler',
    rk4: 'RK4',
    adaptive: '自适应步长',
    symplectic: '辛积分',
    verlet: 'Verlet',
    'discrete-event': '离散事件'
};

const caps = await import(resolve(ROOT, 'physics-core/dist/solver/capabilities.js'));
const audit = JSON.parse(readFileSync(resolve(ROOT, 'docs/wp07/model-solver-audit.json'), 'utf8'));
const golden = JSON.parse(
    readFileSync(resolve(ROOT, 'visualization/tests/accuracy/fixtures/wp07-solver-golden.json'), 'utf8')
);

const auditByModel = new Map(audit.models.map(m => [m.model, m]));
const scenesByModel = new Map();
for (const rec of Object.values(golden.records)) {
    const list = scenesByModel.get(rec.model) ?? [];
    list.push(rec.scene);
    scenesByModel.set(rec.model, list);
}

const rows = caps.CAPABILITIES.map(c => ({
    ...c,
    evidence: auditByModel.get(c.model)?.evidence ?? '',
    scenes: (scenesByModel.get(c.model) ?? []).sort()
})).sort((a, b) => (a.model < b.model ? -1 : a.model > b.model ? 1 : 0));

const escapeCell = v => String(v).replace(/\|/g, '\\|');
const label = k => KIND_LABEL[k] ?? k;

function buildMigrationList() {
    const lines = [];
    lines.push('# WP07 迁移清单 — 模型 → 当前算法 → SolverKind');
    lines.push('');
    lines.push('> 本文件由 `scripts/wp07-gen-solver-docs.mjs` 从能力表（`physics-core/src/solver/capabilities.ts`）');
    lines.push('> 与审计数据（`docs/wp07/model-solver-audit.json`）自动生成，**不要手改**。');
    lines.push('> 「当前算法证据」的行号对应当前工作树的模型 `solve()`。');
    lines.push('');
    lines.push(
        `- 模型总数：**${rows.length}**（\`ModelType\` 全覆盖，含审计口径分歧 ${audit.disagreement} 处，见表末）`
    );
    lines.push(
        `- 场景覆盖：**${Object.keys(golden.records).length}** 个场景全部落到已登记模型；` +
            `其中被场景使用的模型 **${rows.filter(r => r.scenes.length > 0).length}** 个，` +
            `已注册但当前无场景的模型 **${
                rows
                    .filter(r => r.scenes.length === 0)
                    .map(r => '`' + r.model + '`')
                    .join('、') || '无'
            }**`
    );
    lines.push('- 建议 SolverKind = 能力表 `native[0]`，即现有默认路径实际执行的算法（本增量不改变它）');
    lines.push('');
    lines.push('| # | 模型 modelType | 场景数 | 当前算法证据 | 建议 SolverKind | 可选切换 | 后续增量 planned |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    rows.forEach((r, i) => {
        lines.push(
            `| ${i + 1} | \`${r.model}\` | ${r.scenes.length} | ${escapeCell(r.evidence || '闭式采样（逐点公式求值）')} | ` +
                `${label(r.native[0])} | ${r.available.map(label).join(' / ')} | ${r.planned.length ? r.planned.map(label).join(' / ') : '—'} |`
        );
    });
    lines.push('');
    lines.push('## 适配理由（逐模型）');
    lines.push('');
    lines.push('| 模型 | 状态类别 | 适配理由 | 备注 |');
    lines.push('| --- | --- | --- | --- |');
    for (const r of rows) {
        lines.push(
            `| \`${r.model}\` | \`${r.discretization}\` | ${escapeCell(r.rationale)} | ${escapeCell(r.notes ?? '—')} |`
        );
    }
    lines.push('');
    lines.push('## 口径说明：五处「meta.solver 标签 ≠ 实际算法」');
    lines.push('');
    lines.push('| 模型 | `meta.solver` | 实际算法 | 处置 |');
    lines.push('| --- | --- | --- | --- |');
    lines.push(
        '| `vertical-circle` | `analytical` | 细步 RK4 约束积分 | 保留标签（123 场景与渲染层都读它），能力表登记 `native=rk4` + `metaLabel=analytical`，测试锁为白名单例外 |'
    );
    lines.push(
        '| `mechanical-wave` | `analytical` | 闭式行波 + λ/8 自适应空间采样 | 登记 `native=adaptive`，`notes` 说明 adaptive 指空间采样 |'
    );
    lines.push(
        '| `em-combined-field` | `analytical` **或** `numerical` | 速度选择器分支解析 / 其余 Boris | `metaLabel=computed`，`native=[boris, analytical]` 两值登记 |'
    );
    lines.push(
        '| `heat-transfer` | `numerical` | 导热/对流解析 + 辐射 4 子步欧拉 | 登记 `native=euler`，`notes` 说明混合支路 |'
    );
    lines.push(
        '| `electric-field-lines` / `current-magnetic-field` | `analytical` | 场矢量解析 + 场线沿弧长显式欧拉 | 主结果按解析登记，`notes` 标注 `extra` 通道的欧拉追踪 |'
    );
    lines.push('');
    lines.push('## 审计口径分歧（复核后以能力表为准）');
    lines.push('');
    lines.push('| 模型 | 初次审计 | 最终 SolverKind | 理由 |');
    lines.push('| --- | --- | --- | --- |');
    for (const r of rows) {
        const a = auditByModel.get(r.model);
        if (a && a.agreed === false) {
            lines.push(`| \`${r.model}\` | ${a.auditKind} | ${label(r.native[0])} | ${escapeCell(r.rationale)} |`);
        }
    }
    lines.push('');
    return lines.join('\n');
}

function buildCapabilityTable() {
    const lines = [];
    lines.push('# WP07 能力表 — 模型 × SolverKind');
    lines.push('');
    lines.push(
        '> 由 `scripts/wp07-gen-solver-docs.mjs` 自动生成。符号：**●** 原生算法（默认路径）｜**○** 可显式切换｜**◐** 后续增量 planned（当前不可选）｜**×** 禁用（附理由）'
    );
    lines.push('');
    lines.push('## 1. SolverKind 种类与判定口径');
    lines.push('');
    lines.push('| kind | 中文 | 判定口径 |');
    lines.push('| --- | --- | --- |');
    lines.push('| `analytical` | 解析解 | 每个采样点由闭式公式直接求值，无跨步递推 |');
    lines.push('| `boris` | Boris | 带电粒子半步 kick → 磁场精确旋转 → 半步 kick |');
    lines.push('| `euler` | Euler | 显式一阶推进（含随机 Euler–Maruyama、场线弧长欧拉） |');
    lines.push('| `rk4` | RK4 | 固定步长四阶 Runge–Kutta（含约束系统细步 RK4） |');
    lines.push('| `adaptive` | 自适应步长 | 按误差/曲率/波长自动加密采样或分子步 |');
    lines.push('| `symplectic` | 辛积分 | leapfrog / velocity-Verlet，长时能量不漂移 |');
    lines.push('| `verlet` | Verlet | 位置式 Verlet（约束/近邻体系） |');
    lines.push('| `discrete-event` | 离散事件 | 事件驱动或随机抽样推进，无固定时间步递推 |');
    lines.push('');
    lines.push('## 2. 能力矩阵（114 模型 × 8 算法）');
    lines.push('');
    lines.push('| 模型 | ' + KIND_ORDER.map(label).join(' | ') + ' |');
    lines.push('| --- | ' + KIND_ORDER.map(() => '---').join(' | ') + ' |');
    for (const r of rows) {
        const cells = KIND_ORDER.map(k => {
            if (r.native[0] === k) return '●';
            if (r.available.includes(k)) return '○';
            if (r.planned.includes(k)) return '◐';
            return '×';
        });
        lines.push(`| \`${r.model}\` | ${cells.join(' | ')} |`);
    }
    lines.push('');
    lines.push('## 3. 类别级禁用理由');
    lines.push('');
    lines.push(
        '未在模型条目里单独写理由的 (模型, kind) 组合，回退到所属状态类别的模板。类别见能力表 `discretization`。'
    );
    lines.push('');
    const classes = [...new Set(rows.map(r => r.discretization))];
    for (const cls of classes) {
        const members = rows.filter(r => r.discretization === cls).map(r => r.model);
        lines.push(`### \`${cls}\`（${members.length} 个模型）`);
        lines.push('');
        const reasons = new Map();
        for (const m of members) {
            const cap = caps.getCapability(m);
            for (const k of KIND_ORDER) {
                if (cap.available.includes(k) || cap.planned.includes(k) || cap.disabled[k]) continue;
                const reason = caps.disabledReason(m, k);
                if (reason && !reasons.has(k)) reasons.set(k, reason);
            }
        }
        lines.push('| kind | 类别级禁用理由 |');
        lines.push('| --- | --- |');
        for (const [k, reason] of reasons) lines.push(`| ${label(k)} | ${escapeCell(reason)} |`);
        lines.push('');
    }
    lines.push('## 4. 逐模型显式理由（与类别模板不同者）');
    lines.push('');
    lines.push('| 模型 | kind | 理由 |');
    lines.push('| --- | --- | --- |');
    for (const r of rows) {
        for (const [k, reason] of Object.entries(r.disabled)) {
            lines.push(`| \`${r.model}\` | ${label(k)} | ${escapeCell(reason)} |`);
        }
    }
    lines.push('');
    lines.push('## 5. 统计');
    lines.push('');
    const stat = {};
    for (const r of rows) stat[r.native[0]] = (stat[r.native[0]] ?? 0) + 1;
    lines.push('| 原生算法 | 模型数 |');
    lines.push('| --- | --- |');
    for (const k of KIND_ORDER) if (stat[k]) lines.push(`| ${label(k)} | ${stat[k]} |`);
    lines.push(`| **合计** | **${rows.length}** |`);
    lines.push('');
    const switchable = rows.filter(r => r.available.length > 1);
    lines.push(`可显式切换算法的模型：${switchable.map(r => `\`${r.model}\``).join('、') || '无'}`);
    lines.push('');
    const planned = rows.filter(r => r.planned.length);
    lines.push(
        `后续增量 planned 非空的模型：${planned.map(r => `\`${r.model}\`(${r.planned.join('+')})`).join('、') || '无'}`
    );
    lines.push('');
    return lines.join('\n');
}

const outputs = [
    [resolve(ROOT, 'docs/wp07/SOLVER-MIGRATION-LIST.md'), buildMigrationList()],
    [resolve(ROOT, 'docs/wp07/SOLVER-CAPABILITY-TABLE.md'), buildCapabilityTable()]
];

if (process.argv.includes('--check')) {
    const drift = [];
    for (const [path, content] of outputs) {
        let existing;
        try {
            existing = readFileSync(path, 'utf8');
        } catch {
            drift.push(`${path} 缺失`);
            continue;
        }
        if (existing !== content) drift.push(`${path} 与能力表不一致`);
    }
    if (drift.length > 0) {
        console.error(`WP07 文档漂移：\n${drift.join('\n')}\n请运行 node scripts/wp07-gen-solver-docs.mjs`);
        process.exit(1);
    }
    console.log('WP07 文档与能力表一致');
} else {
    for (const [path, content] of outputs) writeFileSync(path, content);
    console.log(`WP07 文档已生成：${outputs.map(([p]) => p.replace(`${ROOT}/`, '')).join('、')}`);
}
