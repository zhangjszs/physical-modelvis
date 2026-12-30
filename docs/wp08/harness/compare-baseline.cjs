#!/usr/bin/env node
/**
 * WP08 — 与 WP01 基线（80 项问题）对比
 *
 * 输入:
 *   /home/trae/shared/audit-wp01/{issues.json,matrix.json,coverage.json}   (WP01 基线, fa8d487)
 *   /tmp/wp08-audit/{issues.json,matrix.json,coverage.json}                (WP08 复测, fa8d487+WP07 累积补丁)
 * 输出:
 *   /tmp/wp08-audit/baseline-diff.json + baseline-diff.md
 *
 * 口径: 问题按 `场景|类别` 对齐 (issues.json 的 id 字段); 矩阵按 `场景|模式|视口|检查` 对齐。
 */
const fs = require('node:fs');
const path = require('node:path');

const BASE = '/home/trae/shared/audit-wp01';
const CUR = '/tmp/wp08-audit';
const OUT = path.join(CUR, 'baseline-diff');

const read = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const baseIssues = read(BASE, 'issues.json').issues;
const curIssues = read(CUR, 'issues.json').issues;
const baseMatrix = read(BASE, 'matrix.json').rows;
const curMatrix = read(CUR, 'matrix.json').rows;
const baseCov = read(BASE, 'coverage.json');
const curCov = read(CUR, 'coverage.json');

const SEV = { blocker: 4, major: 3, minor: 2, info: 1, none: 0 };

const keyOfIssue = i => i.id ?? `${i.sceneId}|${i.category}`;
const rowKey = r => `${r.sceneId}|${r.renderMode}|${r.viewport}|${r.check ?? 'static'}`;

const bMap = new Map(baseIssues.map(i => [keyOfIssue(i), i]));
const cMap = new Map(curIssues.map(i => [keyOfIssue(i), i]));

const fixed = [];
const still = [];
const added = [];
for (const [k, b] of bMap) {
    const c = cMap.get(k);
    if (!c) {
        fixed.push({ id: k, sceneId: b.sceneId, category: b.category, severity: b.severity, source: b.source ?? 'automated', actual: b.actual });
    } else {
        still.push({
            id: k,
            sceneId: b.sceneId,
            category: b.category,
            severityBefore: b.severity,
            severityAfter: c.severity,
            changed: b.severity !== c.severity
        });
    }
}
for (const [k, c] of cMap) {
    if (!bMap.has(k)) added.push({ id: k, sceneId: c.sceneId, category: c.category, severity: c.severity, actual: c.actual });
}

const bRows = new Map(baseMatrix.map(r => [rowKey(r), r]));
const cRows = new Map(curMatrix.map(r => [rowKey(r), r]));
const rowChanged = [];
const rowOnlyBase = [];
const rowOnlyCur = [];
for (const [k, b] of bRows) {
    const c = cRows.get(k);
    if (!c) rowOnlyBase.push(k);
    else if (b.status !== c.status) rowChanged.push({ key: k, before: b.status, after: c.status, beforeFlags: b.flags ?? [], afterFlags: c.flags ?? [] });
}
for (const k of cRows.keys()) if (!bRows.has(k)) rowOnlyCur.push(k);

const byCat = list => {
    const m = {};
    for (const i of list) m[i.category] = (m[i.category] ?? 0) + 1;
    return m;
};

const out = {
    generatedAt: new Date().toISOString(),
    baseline: {
        dir: BASE,
        commit: baseCov.baselineCommit,
        issues: baseIssues.length,
        issuesAutomated: baseIssues.filter(i => (i.source ?? 'automated') === 'automated').length,
        issuesManual: baseIssues.filter(i => i.source === 'visual-review').length,
        matrixRows: baseMatrix.length,
        rowsByStatus: baseCov.rowsByStatus,
        screenshots: baseCov.screenshots,
        capturedScenes: baseCov.capturedScenes
    },
    current: {
        dir: CUR,
        commit: curCov.baselineCommit,
        issues: curIssues.length,
        issuesAutomated: curIssues.filter(i => (i.source ?? 'automated') === 'automated').length,
        matrixRows: curMatrix.length,
        rowsByStatus: curCov.rowsByStatus,
        screenshots: curCov.screenshots,
        capturedScenes: curCov.capturedScenes
    },
    issues: {
        fixedCount: fixed.length,
        stillCount: still.length,
        newCount: added.length,
        fixed,
        still,
        added,
        fixedByCategory: byCat(fixed),
        stillByCategory: byCat(still),
        addedByCategory: byCat(added)
    },
    matrix: {
        commonRows: [...bRows.keys()].filter(k => cRows.has(k)).length,
        changedCount: rowChanged.length,
        changed: rowChanged,
        onlyBaseline: rowOnlyBase.length,
        onlyCurrent: rowOnlyCur.length
    }
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT + '.json', JSON.stringify(out, null, 1));

const md = [];
md.push('# WP08 vs WP01 基线对比\n');
md.push(`- WP01 基线: \`${out.baseline.commit}\`，问题 **${out.baseline.issues}** 项（自动 ${out.baseline.issuesAutomated} / 人工视觉 ${out.baseline.issuesManual}），矩阵 ${out.baseline.matrixRows} 行，截图 ${out.baseline.screenshots} 张`);
md.push(`- WP08 复测: \`${out.current.commit}\` + WP07 累积补丁，问题 **${out.current.issues}** 项（自动 ${out.current.issuesAutomated}），矩阵 ${out.current.matrixRows} 行，截图 ${out.current.screenshots} 张\n`);
md.push('## 问题项对比\n');
md.push('| 结果 | 数量 |');
md.push('| --- | --- |');
md.push(`| 已修复（基线有 / 本轮无） | ${fixed.length} |`);
md.push(`| 仍存在（两轮都有） | ${still.length} |`);
md.push(`| 新引入（本轮有 / 基线无） | ${added.length} |`);
md.push('');
const table = (title, list, cols) => {
    if (!list.length) return;
    md.push(`### ${title}（${list.length}）\n`);
    md.push(cols.head);
    md.push(cols.sep);
    for (const i of list) md.push(cols.row(i));
    md.push('');
};
table('已修复', fixed, {
    head: '| 场景 | 类别 | 基线严重度 | 来源 |',
    sep: '| --- | --- | --- | --- |',
    row: i => `| \`${i.sceneId}\` | ${i.category} | ${i.severity} | ${i.source} |`
});
table('仍存在', still, {
    head: '| 场景 | 类别 | 基线 | 本轮 | 严重度变化 |',
    sep: '| --- | --- | --- | --- | --- |',
    row: i => `| \`${i.sceneId}\` | ${i.category} | ${i.severityBefore} | ${i.severityAfter} | ${i.changed ? '变化' : '不变'} |`
});
table('新引入', added, {
    head: '| 场景 | 类别 | 严重度 | 实际 |',
    sep: '| --- | --- | --- | --- |',
    row: i => `| \`${i.sceneId}\` | ${i.category} | ${i.severity} | ${String(i.actual).replace(/\|/g, '\\|').slice(0, 160)} |`
});
md.push('## 矩阵行对比\n');
md.push('| 结果 | 数量 |');
md.push('| --- | --- |');
md.push(`| 两轮共有行 | ${out.matrix.commonRows} |`);
md.push(`| 状态变化行 | ${out.matrix.changedCount} |`);
md.push(`| 仅基线有 | ${out.matrix.onlyBaseline} |`);
md.push(`| 仅本轮有 | ${out.matrix.onlyCurrent} |`);
if (rowChanged.length) {
    md.push('\n### 状态变化行\n');
    md.push('| 行键 | 基线 | 本轮 |');
    md.push('| --- | --- | --- |');
    for (const r of rowChanged.slice(0, 80)) md.push(`| ${r.key} | ${r.before} | ${r.after} |`);
}
fs.writeFileSync(OUT + '.md', md.join('\n'));

console.log(
    JSON.stringify(
        {
            fixed: fixed.length,
            still: still.length,
            new: added.length,
            rowChanged: rowChanged.length,
            onlyBaseline: rowOnlyBase.length,
            onlyCurrent: rowOnlyCur.length
        },
        null,
        1
    )
);
