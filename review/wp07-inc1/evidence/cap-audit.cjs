// 能力表完整性审计：114 模型 × 8 算法
const core = require('/tmp/wp07/inc1/physics-core/dist/index.js');
const { CAPABILITIES, SOLVER_KINDS, getCapability, disabledReason, MODEL_SOLVER_ROUTES, listModels } = core;

const models = listModels().sort();
const rows = [];
let gaps = [], emptyReasons = [], dupReason = new Map(), plannedFallback = 0;
const classReason = new Map();

for (const model of models) {
    const cap = getCapability(model);
    const row = { model, native: cap.native.join('/'), metaLabel: cap.metaLabel, available: cap.available.join('/'), planned: cap.planned.join('/'), discretization: cap.discretization, cells: {} };
    for (const kind of SOLVER_KINDS) {
        const available = cap.available.includes(kind);
        const reason = available ? null : disabledReason(model, kind);
        if (!available && !reason) gaps.push(`${model}×${kind}`);
        if (!available && reason !== undefined && reason.trim() === '') emptyReasons.push(`${model}×${kind}`);
        if (!available) {
            if (reason && reason.includes('本增量未实现')) plannedFallback++;
            const key = reason;
            dupReason.set(key, (dupReason.get(key) ?? 0) + 1);
            classReason.set(reason, (classReason.get(reason) ?? 0) + 1);
        }
        row.cells[kind] = available ? 'Y' : 'N';
    }
    rows.push(row);
}

console.log('模型数', models.length, '算法数', SOLVER_KINDS.length, '单元格', models.length * SOLVER_KINDS.length);
console.log('缺口数（既不可用也无理由）', gaps.length, gaps.slice(0, 10));
console.log('空理由数', emptyReasons.length);
console.log('能力表条目数', CAPABILITIES.length, '去重模型数', new Set(CAPABILITIES.map(c => c.model)).size);
console.log('路由表条目数', Object.keys(MODEL_SOLVER_ROUTES).length);
console.log('可用单元格', rows.reduce((n, r) => n + r.available.split('/').length, 0));
console.log('禁用单元格', models.length * SOLVER_KINDS.length - rows.reduce((n, r) => n + r.available.split('/').length, 0));
console.log('引用"本增量未实现"通用回退的单元格数', plannedFallback);
console.log('不同禁用理由文案数', dupReason.size);
console.log('最长理由长度', Math.max(...[...dupReason.keys()].map(k => (k ?? '').length)));
console.log('最短理由长度', Math.min(...[...dupReason.keys()].map(k => (k ?? '').length)));
// 理由里是否含机理关键词
const mech = ['守恒', '误差', '发散', '漂移', '结构', '递推', '右端函数', '无电磁场', '随机', '约束', '闭式', '解析', '样本', '步长', '辛', '回旋', '能量', '初等解', '计算', '采样', '无时间演化', '事件', '守恒量', '积分', '近似'];
const weak = [...dupReason.keys()].filter(k => k && !mech.some(m => k.includes(m)));
console.log('不含任何机理关键词的理由文案数', weak.length, weak.slice(0, 5));
// 输出矩阵摘要（按 discretization 分组）
const byClass = {};
for (const r of rows) (byClass[r.discretization] ??= []).push(r.model);
for (const [k, v] of Object.entries(byClass)) console.log(`  ${k}: ${v.length} 个模型`);
// 可用多种算法的模型
const multi = rows.filter(r => r.available.includes('/'));
console.log('可切换算法的模型', multi.length, multi.map(r => `${r.model}(${r.available})`).join(', '));
// 元标签分布
const labels = {};
for (const r of rows) labels[r.metaLabel] = (labels[r.metaLabel] ?? 0) + 1;
console.log('metaLabel 分布', JSON.stringify(labels));
// native 分布
const natives = {};
for (const r of rows) natives[r.native] = (natives[r.native] ?? 0) + 1;
console.log('native 分布', JSON.stringify(natives));

require('fs').writeFileSync('/tmp/wp07/cap-matrix.json', JSON.stringify(rows, null, 1));
require('fs').writeFileSync('/tmp/wp07/cap-reasons.json', JSON.stringify([...dupReason.entries()].sort((a, b) => b[1] - a[1]), null, 1));
