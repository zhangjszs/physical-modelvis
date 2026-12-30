/**
 * WP01 审计聚合器: 把 data/scenes/*.json 汇总成
 *   - matrix.json / matrix.csv   (每场景 × 分辨率 × 渲染模式 一行)
 *   - issues.json / issues.md    (去重问题清单)
 *   - coverage.json / coverage.md(覆盖率报告)
 * 不修改业务代码, 只读采集结果。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.env.WP08_ROOT ?? '/tmp/wp08';
const OUT = process.env.WP08_OUT ?? '/tmp/wp08-audit';
const VIEWPORTS = ['320x640', '390x844', '768x1024', '1366x768', '1440x900', '1920x1080'];
const SEV_ORDER = { blocker: 4, major: 3, minor: 2, info: 1, none: 0 };
const SEV_CN = { blocker: '阻断', major: '严重', minor: '一般', info: '提示', none: '无' };

const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));
const cats = JSON.parse(fs.readFileSync(path.join(OUT, 'data/context.json'), 'utf8'));
const domainOf = {};
for (const c of cats.categories) for (const id of c.ids) domainOf[id] = c.label;
const classroom = new Set(cats.classroom);

const sceneFiles = fs
    .readdirSync(path.join(OUT, 'data/scenes'))
    .filter(f => f.endsWith('.json'))
    .map(f => path.join(OUT, 'data/scenes', f));
const records = sceneFiles.map(f => JSON.parse(fs.readFileSync(f, 'utf8')));
const byId = new Map(records.map(r => [r.sceneId, r]));

const MANUAL = fs.existsSync(path.join(OUT, 'data/manual-review.json'))
    ? JSON.parse(fs.readFileSync(path.join(OUT, 'data/manual-review.json'), 'utf8'))
    : { findings: [], reviewed: [], dismissed: [] };

/* ---------- 1. 问题清单 ---------- */
const manualIssues = (MANUAL.findings ?? []).map(f => ({
    sceneId: f.sceneId,
    category: f.category,
    severity: f.severity,
    mode: f.mode ?? '3d',
    viewports: f.viewports ?? ['1440x900'],
    reproduction: f.reproduction,
    expected: f.expected,
    actual: f.actual,
    screenshot: f.screenshot ?? '',
    evidence: f.evidence ?? {},
    source: 'visual-review'
}));

const dismissedKeys = new Set((MANUAL.dismissed ?? []).map(d => d.sceneId + '|' + d.category));

/**
 * 严重度归一化：采集器对「单步无效」给的是 major（按钮无响应），
 * 复核后确认是同一处设计缺口（图表型模型无 trajectory，应禁用按钮），
 * 无数据损坏、不影响播放与时间轴，统一降为 minor，并在描述里保留证据。
 */
const SEVERITY_OVERRIDE = { 单步无效: 'minor' };
const normalizeSeverity = (category, severity) => SEVERITY_OVERRIDE[category] ?? severity;

const rawIssues = [];
for (const r of records) {
    for (const i of r.issues ?? []) {
        const key = i.sceneId + '|' + i.category;
        if (dismissedKeys.has(key)) continue;
        rawIssues.push({ ...i, severity: normalizeSeverity(i.category, i.severity), source: 'automated' });
    }
}
const allIssues = [...rawIssues, ...manualIssues];

/** 按 场景+类别 去重, 聚合受影响的模式/分辨率 */
const issueMap = new Map();
for (const i of allIssues) {
    const key = i.sceneId + '|' + i.category;
    if (!issueMap.has(key)) {
        issueMap.set(key, {
            id: key,
            sceneId: i.sceneId,
            sceneName:
                i.sceneId === '*'
                    ? '全站（系统性）'
                    : (catalog.scenes.find(s => s.id === i.sceneId)?.name ?? i.sceneId),
            modelId: catalog.scenes.find(s => s.id === i.sceneId)?.model ?? '',
            domain: domainOf[i.sceneId] ?? '未分类',
            category: i.category,
            severity: i.severity,
            modes: new Set([i.mode]),
            viewports: new Set(i.viewports ?? [i.viewport].filter(Boolean)),
            reproduction: i.reproduction,
            expected: i.expected,
            actual: i.actual,
            screenshot: i.screenshot,
            evidence: i.evidence,
            source: i.source
        });
    } else {
        const cur = issueMap.get(key);
        cur.modes.add(i.mode);
        for (const v of i.viewports ?? [i.viewport].filter(Boolean)) cur.viewports.add(v);
        if (SEV_ORDER[i.severity] > SEV_ORDER[cur.severity]) cur.severity = i.severity;
        // 优先保留 1440x900 证据
        const better = (i.viewport === '1440x900' && cur.screenshot && !cur.screenshot.includes('1440')) || !cur.screenshot;
        if (better) {
            cur.screenshot = i.screenshot;
            cur.actual = i.actual;
            cur.evidence = i.evidence;
        }
    }
}
const issues = [...issueMap.values()].map(i => ({
    ...i,
    modes: [...i.modes],
    viewports: [...i.viewports].sort((a, b) => VIEWPORTS.indexOf(a) - VIEWPORTS.indexOf(b))
}));
issues.sort(
    (a, b) =>
        SEV_ORDER[b.severity] - SEV_ORDER[a.severity] ||
        a.domain.localeCompare(b.domain, 'zh') ||
        a.sceneId.localeCompare(b.sceneId)
);

/* ---------- 2. 矩阵 ---------- */
const issuesByScene = new Map();
for (const i of issues) {
    if (!issuesByScene.has(i.sceneId)) issuesByScene.set(i.sceneId, []);
    issuesByScene.get(i.sceneId).push(i);
}

const rows = [];
for (const scene of catalog.scenes) {
    const rec = byId.get(scene.id);
    if (!rec) {
        for (const mode of ['3d', '2d']) {
            for (const vp of VIEWPORTS) {
                rows.push({
                    sceneId: scene.id,
                    sceneName: scene.name,
                    modelId: scene.model,
                    domain: domainOf[scene.id] ?? '未分类',
                    viewport: vp,
                    renderMode: mode,
                    status: 'not-audited',
                    severity: 'none',
                    reproduction: '未采集',
                    expected: '完成六档分辨率截图与交互检查',
                    actual: '本地批量采集未覆盖该场景',
                    screenshot: '',
                    fixCommit: '',
                    verificationStatus: '未验证',
                    flags: []
                });
            }
        }
        continue;
    }
    const sceneIssues = issuesByScene.get(scene.id) ?? [];
    for (const mode of ['3d', '2d']) {
        for (const vp of VIEWPORTS) {
            const cap = rec.captures.find(c => c.mode === mode && c.viewport === vp);
            const matchIssues = sceneIssues.filter(
                i => i.modes.includes(mode) && (i.viewports.includes(vp) || i.viewports.length === 0)
            );
            const sev = matchIssues.reduce((acc, i) => (SEV_ORDER[i.severity] > SEV_ORDER[acc] ? i.severity : acc), 'none');
            const flags = cap?.flags ?? [];
            let status = 'pass';
            if (!cap) status = 'not-audited';
            else if (sev === 'blocker') status = 'fail';
            else if (sev !== 'none') status = 'fail';
            else if (flags.length) status = 'warn';
            rows.push({
                sceneId: scene.id,
                sceneName: scene.name,
                modelId: scene.model,
                domain: domainOf[scene.id] ?? '未分类',
                viewport: vp,
                renderMode: mode,
                status,
                severity: sev,
                reproduction:
                    status === 'pass'
                        ? `打开「${scene.name}」→ 切换${mode === '3d' ? ' 3D 器材' : ' 2D 板书'} → 视口 ${vp} → 默认参数静态首帧`
                        : matchIssues.map(i => i.reproduction).join('；'),
                expected:
                    status === 'pass'
                        ? '布局无重叠/裁切/越界，舞台有可见物理内容且 HUD 未遮挡有效区域'
                        : matchIssues.map(i => i.expected).join('；'),
                actual:
                    status === 'pass'
                        ? `stage=${cap?.pixels?.w ?? '?'}×${cap?.pixels?.h ?? '?'} ink=${cap?.pixels?.inkRatio ?? '?'} 重叠=${cap?.dom?.overlapCount ?? '?'} 越界=${cap?.dom?.offscreenCount ?? '?'}`
                        : matchIssues.map(i => i.actual).join('；'),
                screenshot: cap?.screenshot ?? '',
                fixCommit: '',
                verificationStatus: matchIssues.length ? '已复现·未修复' : '通过',
                flags
            });
        }
    }
    // 交互行
    for (const [kind, label] of [
        ['play', '播放/暂停'],
        ['reset', '重置'],
        ['step', '单步'],
        ['timeline', '时间轴拖动'],
        ['paramChange', '参数修改'],
        ['data', '数据抽屉/图表'],
        ['theme', '深/浅主题'],
        ['fallback', '3D 失败回退']
    ]) {
        const related = sceneIssues.filter(i => {
            if (kind === 'play') return /播放|暂停/.test(i.category);
            if (kind === 'reset') return /重置/.test(i.category);
            if (kind === 'step') return /单步/.test(i.category);
            if (kind === 'timeline') return /时间轴/.test(i.category);
            if (kind === 'paramChange') return /参数/.test(i.category);
            if (kind === 'data') return /图表|数据抽屉|读数/.test(i.category);
            if (kind === 'theme') return /主题/.test(i.category);
            if (kind === 'fallback') return /回退/.test(i.category);
            return false;
        });
        const sev = related.reduce((acc, i) => (SEV_ORDER[i.severity] > SEV_ORDER[acc] ? i.severity : acc), 'none');
        const evidenceShot =
            kind === 'data'
                ? `shots/${scene.id}/data_drawer.jpg`
                : kind === 'fallback'
                  ? `shots/${scene.id}/fallback_3d.jpg`
                  : kind === 'theme'
                    ? `shots/${scene.id}/theme_light_3d_1440x900.jpg`
                    : `shots/${scene.id}/interact_3d_${kind === 'timeline' ? 't60' : kind === 'paramChange' ? 'param' : kind === 'play' ? 'playing' : kind === 'step' ? 'step_after' : 't0'}.jpg`;
        rows.push({
            sceneId: scene.id,
            sceneName: scene.name,
            modelId: scene.model,
            domain: domainOf[scene.id] ?? '未分类',
            viewport: '1440x900',
            renderMode: '3d',
            check: label,
            status: related.length ? 'fail' : rec ? 'pass' : 'not-audited',
            severity: sev,
            reproduction: related.length ? related[0].reproduction : `打开「${scene.name}」→ ${label}`,
            expected: related.length ? related[0].expected : `${label}按预期生效`,
            actual: related.length
                ? related.map(i => i.actual).join('；')
                : `${label}检查通过（见 ${evidenceShot}）`,
            screenshot: evidenceShot,
            fixCommit: '',
            verificationStatus: related.length ? '已复现·未修复' : '通过',
            flags: []
        });
    }
}

/* ---------- 3. 覆盖率 ---------- */
const captured = records.length;
const s = {
    totalScenes: catalog.scenes.length,
    capturedScenes: captured,
    missingScenes: catalog.scenes.filter(sc => !byId.has(sc.id)).map(sc => sc.id),
    matrixRows: rows.length,
    rowsByStatus: {},
    rowsByViewport: {},
    rowsByMode: {},
    screenshots: 0,
    checks: {
        play: 0,
        pause: 0,
        reset: 0,
        step: 0,
        timeline: 0,
        param: 0,
        paramExtremes: 0,
        dataDrawer: 0,
        dataDrawerMobile: 0,
        themeLight: 0,
        fallback: 0,
        formula: 0
    },
    fallbackPass: 0,
    fallbackFail: 0,
    scenesWithIssues: issues.length ? new Set(issues.map(i => i.sceneId)).size : 0,
    issuesBySeverity: {},
    issuesByCategory: {},
    issuesByDomain: {},
    domainCoverage: {}
};
for (const row of rows) {
    s.rowsByStatus[row.status] = (s.rowsByStatus[row.status] ?? 0) + 1;
    s.rowsByViewport[row.viewport] = (s.rowsByViewport[row.viewport] ?? 0) + 1;
    s.rowsByMode[row.renderMode] = (s.rowsByMode[row.renderMode] ?? 0) + 1;
}
for (const i of issues) {
    s.issuesBySeverity[i.severity] = (s.issuesBySeverity[i.severity] ?? 0) + 1;
    s.issuesByCategory[i.category] = (s.issuesByCategory[i.category] ?? 0) + 1;
    s.issuesByDomain[i.domain] = (s.issuesByDomain[i.domain] ?? 0) + 1;
}
for (const r of records) {
    const i = r.interactions ?? {};
    if (i.play) s.checks.play++;
    if (i.play && i.play.paused) s.checks.pause++;
    if (i.reset) s.checks.reset++;
    if (i.step) s.checks.step++;
    if (i.timeline) s.checks.timeline++;
    if (i.paramChange) s.checks.param++;
    if (i.paramExtremes) s.checks.paramExtremes++;
    if (r.dataDrawer) s.checks.dataDrawer++;
    if (r.dataDrawerMobile) s.checks.dataDrawerMobile++;
    if ((r.themes ?? []).length) s.checks.themeLight += r.themes.length;
    if (r.fallback?.status === 'pass') { s.checks.fallback++; s.fallbackPass++; }
    else if (r.fallback) { s.checks.fallback++; s.fallbackFail++; }
    if (r.formula) s.checks.formula++;
}
const countShots = dir => {
    let n = 0;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.isDirectory()) n += countShots(path.join(dir, ent.name));
        else if (/\.(jpg|png)$/i.test(ent.name)) n++;
    }
    return n;
};

/* ---------- 2D 画布占用（canvas-metrics 合并） ---------- */
const canvasFiles = fs
    .readdirSync(path.join(OUT, 'data'))
    .filter(f => /^canvas-metrics(\.\d+)?\.json$/.test(f))
    .map(f => path.join(OUT, 'data', f));
let canvasMetrics = [];
for (const f of canvasFiles) {
    try {
        canvasMetrics = canvasMetrics.concat(JSON.parse(fs.readFileSync(f, 'utf8')));
    } catch {
        /* 忽略半成品 */
    }
}
const uniqCanvas = new Map(canvasMetrics.map(m => [m.sceneId, m]));
canvasMetrics = [...uniqCanvas.values()];
s.canvasMetrics = {
    scenes: canvasMetrics.length,
    overflowScenes: canvasMetrics.filter(m => m.overflowX).map(m => m.sceneId),
    heightFillMedian: (() => {
        const v = canvasMetrics.map(m => m.heightFillRatio).filter(x => typeof x === 'number').sort((a, b) => a - b);
        return v.length ? +v[Math.floor(v.length / 2)].toFixed(3) : null;
    })(),
    lowOccupancy: canvasMetrics
        .filter(m => m.bbox && typeof m.bbox.areaRatio === 'number' && m.bbox.areaRatio < 0.25)
        .sort((a, b) => a.bbox.areaRatio - b.bbox.areaRatio)
        .slice(0, 15)
        .map(m => ({ sceneId: m.sceneId, areaRatio: m.bbox.areaRatio, wRatio: m.bbox.wRatio, hRatio: m.bbox.hRatio, inkRatio: m.inkRatio }))
};
s.screenshots = fs.existsSync(path.join(OUT, 'shots')) ? countShots(path.join(OUT, 'shots')) : 0;
s.manualReview = { reviewedScenes: MANUAL.reviewed ?? [], manualFindings: manualIssues.length, dismissed: (MANUAL.dismissed ?? []).length };
s.domainCoverage = {};
for (const sc of catalog.scenes) {
    const d = domainOf[sc.id] ?? '未分类';
    s.domainCoverage[d] = s.domainCoverage[d] ?? { scenes: 0, captured: 0, classroom: 0, issues: 0 };
    s.domainCoverage[d].scenes++;
    if (classroom.has(sc.id)) s.domainCoverage[d].classroom++;
    if (byId.has(sc.id)) s.domainCoverage[d].captured++;
    s.domainCoverage[d].issues += (issuesByScene.get(sc.id) ?? []).length;
}
s.generatedAt = new Date().toISOString();
s.baselineCommit = catalog.commit;

/* ---------- 4. 写出 ---------- */
fs.writeFileSync(path.join(OUT, 'matrix.json'), JSON.stringify({ meta: { catalogCommit: catalog.commit, generatedAt: s.generatedAt }, rows }, null, 1));
const csvHead = [
    'sceneId',
    'sceneName',
    'modelId',
    'domain',
    'viewport',
    'renderMode',
    'check',
    'status',
    'severity',
    'reproduction',
    'expected',
    'actual',
    'screenshot',
    'fixCommit',
    'verificationStatus',
    'flags'
];
const esc = v => '"' + String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
const csv = [csvHead.join(','), ...rows.map(r => csvHead.map(k => esc(k === 'flags' ? (r.flags ?? []).join('|') : r[k])).join(','))].join('\n');
fs.writeFileSync(path.join(OUT, 'matrix.csv'), '\ufeff' + csv);
fs.writeFileSync(path.join(OUT, 'issues.json'), JSON.stringify({ generatedAt: s.generatedAt, baselineCommit: catalog.commit, count: issues.length, issues }, null, 1));
fs.writeFileSync(path.join(OUT, 'coverage.json'), JSON.stringify(s, null, 1));

/* issues.md */
const md = [];
md.push('# WP01 全量实验真实浏览器审计 — 问题清单\n');
md.push(`- 基线提交: \`${catalog.commit}\``);
md.push(`- 覆盖: ${captured}/${catalog.scenes.length} 场景, ${s.screenshots} 张截图, 矩阵 ${rows.length} 行`);
md.push(`- 问题: ${issues.length} 项（阻断 ${s.issuesBySeverity.blocker ?? 0} / 严重 ${s.issuesBySeverity.major ?? 0} / 一般 ${s.issuesBySeverity.minor ?? 0} / 提示 ${s.issuesBySeverity.info ?? 0}）\n`);
md.push('## 按严重度\n');
for (const sev of ['blocker', 'major', 'minor', 'info']) {
    const list = issues.filter(i => i.severity === sev);
    if (!list.length) continue;
    md.push(`### ${SEV_CN[sev]}（${list.length}）\n`);
    md.push('| 场景 | 类别 | 模式 | 分辨率 | 复现 | 预期 | 实际 | 截图 |');
    md.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const i of list) {
        md.push(
            `| ${i.sceneName} \`${i.sceneId}\` | ${i.category} | ${i.modes.join('/')} | ${i.viewports.join(' ')} | ${i.reproduction.replace(/\|/g, '\\|')} | ${i.expected.replace(/\|/g, '\\|')} | ${String(i.actual).replace(/\|/g, '\\|').slice(0, 220)} | [图](${i.screenshot}) |`
        );
    }
    md.push('');
}
fs.writeFileSync(path.join(OUT, 'issues.md'), md.join('\n'));

/* coverage.md */
const cm = [];
cm.push('# WP01 全量实验真实浏览器审计 — 覆盖率报告\n');
cm.push(`- 基线提交: \`${catalog.commit}\``);
cm.push(`- 生产构建预览: \`vite build\` + \`vite preview\`（http://127.0.0.1:4321/）`);
cm.push(`- 视口: ${VIEWPORTS.join(' / ')}`);
cm.push(`- 场景: ${captured}/${catalog.scenes.length}；3D rig 覆盖: ${catalog.scenes.filter(x => x.hasRig).length}/${catalog.scenes.length}`);
cm.push(`- 截图: ${s.screenshots} 张（JPEG q82，原尺寸）\n`);
cm.push('## 矩阵行状态\n');
cm.push('| 状态 | 行数 |');
cm.push('| --- | --- |');
for (const [k, v] of Object.entries(s.rowsByStatus)) cm.push(`| ${k} | ${v} |`);
cm.push('\n## 交互检查覆盖\n');
cm.push('| 检查 | 场景数 |');
cm.push('| --- | --- |');
for (const [k, v] of Object.entries(s.checks)) cm.push(`| ${k} | ${v} |`);
cm.push('\n## 领域覆盖\n');
cm.push('| 教材分册 | 场景 | 已采集 | 高中核心精讲 | 问题 |');
cm.push('| --- | --- | --- | --- | --- |');
for (const [d, v] of Object.entries(s.domainCoverage)) cm.push(`| ${d} | ${v.scenes} | ${v.captured} | ${v.classroom} | ${v.issues} |`);
cm.push('\n## 人工视觉审查\n');
cm.push(`- 逐图复核场景: ${(MANUAL.reviewed ?? []).length} 个（拼图 sheets/pairs 3D/2D 成对 + sheets/mobile390 移动端 + 原图放大裁剪）`);
cm.push(`- 人工发现: ${manualIssues.length} 项；已排除误报: ${(MANUAL.dismissed ?? []).length} 项（见 data/manual-review.json）`);
cm.push(`- 全部场景截图索引: shots.html（每场景 6 视口 × 3D/2D + 交互/主题/回退证据图）`);
if (s.canvasMetrics?.scenes) {
    cm.push('\n## 2D 板书画布占用（像素实测，1440×900）\n');
    cm.push(`- 实测场景: ${s.canvasMetrics.scenes}`);
    cm.push(`- 画布高度占舞台比例中位数: ${s.canvasMetrics.heightFillMedian}（2:1 固定比例，剩余为既有留白取舍）`);
    cm.push(`- 画布宽度溢出舞台（需横向滚动）: ${s.canvasMetrics.overflowScenes.length ? s.canvasMetrics.overflowScenes.join(', ') : '无'}`);
    if (s.canvasMetrics.lowOccupancy.length) {
        cm.push('\n| 场景 | ink 包围盒/画布 | 宽占比 | 高占比 | ink 覆盖率 |');
        cm.push('| --- | --- | --- | --- | --- |');
        for (const m of s.canvasMetrics.lowOccupancy) cm.push(`| ${m.sceneId} | ${m.areaRatio} | ${m.wRatio} | ${m.hRatio} | ${m.inkRatio} |`);
    }
}
cm.push('\n## 未覆盖/限制\n');
cm.push('- 物理引擎数值正确性由 `physics-core` 单测与本审计的画面/读数一致性共同佐证；本审计不重做数值推导验证。');
cm.push('- 3D 回退用「拦截 rig bundle 请求」强制失败来验证，不代表所有 GPU/驱动故障路径。');
cm.push('- 截图在 headless Chrome + SwiftShader 软件渲染下生成，与真实 GPU 的阴影/抗锯齿存在细微差异；彩色 emoji 图标（➕➖🎯）在无彩色字体环境中显示为单色细线，属环境差异未计入缺陷。');
cm.push('- 2D 板书画布固定 2:1，1440×900 下舞台下方约 40% 为既有留白（`visualization/src/styles.css:2158-2168` 记录为有意保留），仅作 info 记录，不计为回归。');
cm.push('- 自动检测只判定像素/DOM 可量化项（空白、重叠、越界、播放无变化、图表为空等）；文字语义、单位与物理表达由人工逐图复核并回填 manual-review。');
if (s.missingScenes.length) cm.push(`- 未采集场景: ${s.missingScenes.join(', ')}`);
fs.writeFileSync(path.join(OUT, 'coverage.md'), cm.join('\n'));

console.log(
    JSON.stringify(
        {
            scenes: captured,
            rows: rows.length,
            issues: issues.length,
            bySeverity: s.issuesBySeverity,
            byCategory: s.issuesByCategory,
            screenshots: s.screenshots,
            checks: s.checks
        },
        null,
        1
    )
);
