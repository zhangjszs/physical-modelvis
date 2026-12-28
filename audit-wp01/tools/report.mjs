/** 生成 audit-wp01/report.html（自包含: 内嵌矩阵/问题/覆盖率, 相对路径引用截图） */
import fs from 'node:fs';
import path from 'node:path';

const OUT = '/workspace/physical-modelvis-pcthajmo/audit-wp01';
const matrix = JSON.parse(fs.readFileSync(path.join(OUT, 'matrix.json'), 'utf8'));
const issues = JSON.parse(fs.readFileSync(path.join(OUT, 'issues.json'), 'utf8'));
const cov = JSON.parse(fs.readFileSync(path.join(OUT, 'coverage.json'), 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));

const SEV = { blocker: ['阻断', '#ef4444'], major: ['严重', '#f97316'], minor: ['一般', '#eab308'], info: ['提示', '#38bdf8'], none: ['通过', '#22c55e'] };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const issueCards = issues.issues
    .map(
        i => `<tr data-sev="${i.severity}" data-domain="${esc(i.domain)}" data-scene="${esc(i.sceneId)}">
  <td><span class="sev" style="background:${SEV[i.severity][1]}">${SEV[i.severity][0]}</span></td>
  <td><b>${esc(i.sceneName)}</b><div class="muted">${esc(i.sceneId)} · ${esc(i.modelId)}</div></td>
  <td>${esc(i.category)}<div class="muted">${esc(i.modes.join(' / '))} · ${esc(i.viewports.join(' '))}</div></td>
  <td class="repro">${esc(i.reproduction)}</td>
  <td>${esc(i.expected)}</td>
  <td>${esc(i.actual)}</td>
  <td>${i.screenshot ? `<a href="${esc(i.screenshot)}" target="_blank"><img class="thumb" src="${esc(i.screenshot)}" loading="lazy" alt="screenshot"></a>` : '—'}</td>
</tr>`
    )
    .join('');

const rowCards = matrix.rows
    .filter(r => r.status !== 'pass')
    .map(
        r => `<tr data-status="${r.status}" data-sev="${r.severity}" data-scene="${esc(r.sceneId)}">
  <td>${esc(r.sceneId)}</td>
  <td>${esc(r.viewport)}</td>
  <td>${esc(r.renderMode)}</td>
  <td>${esc(r.check ?? '静态首帧')}</td>
  <td><span class="sev" style="background:${(SEV[r.severity] ?? SEV.none)[1]}">${(SEV[r.severity] ?? SEV.none)[0]}</span> ${esc(r.status)}</td>
  <td>${esc((r.flags ?? []).join(', '))}</td>
  <td class="repro">${esc(r.actual).slice(0, 260)}</td>
  <td>${r.screenshot ? `<a href="${esc(r.screenshot)}" target="_blank">截图</a>` : '—'}</td>
</tr>`
    )
    .join('');

const domainRows = Object.entries(cov.domainCoverage)
    .map(([d, v]) => `<tr><td>${esc(d)}</td><td>${v.scenes}</td><td>${v.captured}</td><td>${v.classroom}</td><td>${v.issues}</td></tr>`)
    .join('');

const checkRows = Object.entries(cov.checks)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v}</td></tr>`)
    .join('');

const manualOnly = issues.issues.filter(i => i.source === 'visual-review');
const reviewRows = manualOnly
    .map(
        i => `<tr>
  <td><span class="sev" style="background:${SEV[i.severity][1]}">${SEV[i.severity][0]}</span></td>
  <td><b>${esc(i.sceneName)}</b><div class="muted">${esc(i.sceneId)} · ${esc(i.modelId)}</div></td>
  <td>${esc(i.category)}<div class="muted">${esc(i.modes.join(' / '))} · ${esc(i.viewports.join(' '))}</div></td>
  <td class="repro">${esc(i.reproduction)}</td>
  <td>${esc(i.expected)}</td>
  <td>${esc(i.actual)}</td>
  <td>${i.evidence?.crop ? `<a href="${esc(i.evidence.crop)}" target="_blank"><img class="thumb" src="${esc(i.evidence.crop)}" loading="lazy" alt="crop"></a>` : ''}${i.screenshot ? `<a class="mu" href="${esc(i.screenshot)}" target="_blank">整屏截图</a>` : ''}</td>
</tr>`
    )
    .join('');

const reviewedCount = cov.manualReview?.reviewedScenes?.length ?? 0;
const sheetCount = (() => {
    const dir = path.join(OUT, 'sheets');
    if (!fs.existsSync(dir)) return 0;
    let n = 0;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
        if (d.isDirectory()) n += fs.readdirSync(path.join(dir, d.name)).filter(f => f.endsWith('.jpg')).length;
    }
    return n;
})();

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>PhysVis WP01 全量实验真实浏览器审计报告</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#0b1020;--panel:#111a2e;--line:#22304a;--text:#e2e8f0;--muted:#8fa3bf;--accent:#38bdf8}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.6 -apple-system,"Segoe UI","Noto Sans CJK SC",sans-serif}
header{padding:28px 32px 12px}
h1{margin:0 0 6px;font-size:26px}
h2{margin:32px 0 12px;font-size:19px;border-left:3px solid var(--accent);padding-left:10px}
.wrap{padding:0 32px 60px;max-width:1680px}
.muted{color:var(--muted);font-size:12px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:16px 0 8px}
.kpi{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px 14px}
.kpi b{display:block;font-size:24px}
.kpi span{color:var(--muted);font-size:12px}
table{width:100%;border-collapse:collapse;background:var(--panel);border:1px solid var(--line)}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top;text-align:left;font-size:13px}
th{position:sticky;top:0;background:#152036;z-index:1;cursor:pointer}
tr:hover td{background:#16233a}
.sev{display:inline-block;color:#08101f;font-weight:700;border-radius:6px;padding:1px 6px;font-size:12px}
.repro{min-width:260px;color:#cbd5e1}
.thumb{width:180px;border:1px solid var(--line);border-radius:6px;display:block}
.mu{display:inline-block;margin-top:6px;color:#7dd3fc;font-size:12px;text-decoration:none}
.filters{display:flex;gap:10px;flex-wrap:wrap;margin:10px 0}
select,input[type=search]{background:#0f172a;color:var(--text);border:1px solid var(--line);border-radius:8px;padding:6px 10px}
.note{background:#0f1b30;border:1px solid var(--line);border-radius:10px;padding:14px 16px;margin:12px 0}
code{background:#0f172a;padding:1px 5px;border-radius:4px}
.tabs{display:flex;gap:8px;margin:8px 0 14px}
.tabs button{background:var(--panel);border:1px solid var(--line);color:var(--text);padding:6px 14px;border-radius:8px;cursor:pointer}
.tabs button.active{border-color:var(--accent);color:var(--accent)}
.hidden{display:none}
</style></head><body>
<header>
  <h1>PhysVis WP01｜全量实验真实浏览器审计（P0）</h1>
  <div class="muted">基线提交 <code>${esc(cov.baselineCommit)}</code> · 生成于 ${esc(cov.generatedAt)} · 生产构建 <code>vite build</code> + <code>vite preview</code> · headless Chrome + SwiftShader</div>
  <div class="kpis">
    <div class="kpi"><b>${cov.capturedScenes}/${cov.totalScenes}</b><span>已审计场景</span></div>
    <div class="kpi"><b>${cov.screenshots}</b><span>截图</span></div>
    <div class="kpi"><b>${matrix.rows.length}</b><span>审计矩阵行</span></div>
    <div class="kpi"><b>${issues.count}</b><span>去重问题</span></div>
    <div class="kpi"><b>${cov.issuesBySeverity.blocker ?? 0}</b><span>阻断</span></div>
    <div class="kpi"><b>${cov.issuesBySeverity.major ?? 0}</b><span>严重</span></div>
    <div class="kpi"><b>${cov.issuesBySeverity.minor ?? 0}</b><span>一般</span></div>
  </div>
  <div class="note">判定口径：只读审计，不修改业务代码；<code>status</code> 为 <code>pass/fail/warn/not-audited</code>，<code>severity</code> 为 <code>blocker/major/minor/info</code>；<code>fixCommit</code> 留空表示本轮未修复；<code>verificationStatus</code> 记录「已复现·未修复 / 通过」。自动检测仅覆盖像素与 DOM 可判定的问题，文字级与语义级问题由人工逐图视觉审查补充。</div>
  <div class="note">交付物：<a href="matrix.csv">matrix.csv</a> · <a href="matrix.json">matrix.json</a> · <a href="issues.md">issues.md</a> · <a href="issues.json">issues.json</a> · <a href="coverage.md">coverage.md</a> · <a href="shots.html">截图索引（全部场景 × 6 视口 × 2 模式）</a> · <a href="sheets/">审查拼图</a> · <a href="evidence/">放大取证件</a></div>
</header>
<div class="wrap">
<h2>人工视觉审查（${reviewedCount} 场景逐图复核 · 发现 ${manualOnly.length} 项）</h2>
<div class="note">审查方式：① 按 1440×900 生成 3D/2D 成对拼图（<code>sheets/pairs</code>）与 390×844 移动端拼图（<code>sheets/mobile390</code>）逐张浏览；② 对每个自动标记项、每处可疑重叠/遮挡/空白的场景，用 <code>tools/crop.mjs</code> 裁原图放大 3-6 倍复核文字与坐标轴读数；③ 对读数类问题回到 <code>physics-core</code> 引擎独立求解比对（如热敏电阻 R(T)、力的合成余弦定理、声波波形采样）。拼图共 ${sheetCount} 张，未把缩略图伪影当作缺陷，误报记入 <code>data/manual-review.json</code> 的 <code>dismissed</code>。</div>
<table id="t-manual"><thead><tr><th>严重度</th><th>场景</th><th>问题类别</th><th>复现</th><th>预期</th><th>实际</th><th>取证</th></tr></thead><tbody>${reviewRows}</tbody></table>

<h2>问题清单（${issues.count}）</h2>
<div class="filters">
  <select id="f-sev"><option value="">全部严重度</option><option value="blocker">阻断</option><option value="major">严重</option><option value="minor">一般</option><option value="info">提示</option></select>
  <select id="f-domain"><option value="">全部领域</option>${[...new Set(issues.issues.map(i => i.domain))].map(d => `<option>${esc(d)}</option>`).join('')}</select>
  <input type="search" id="f-q" placeholder="搜索场景 / 类别 / 描述">
</div>
<table id="t-issues"><thead><tr><th>严重度</th><th>场景</th><th>问题类别</th><th>复现</th><th>预期</th><th>实际</th><th>证据</th></tr></thead><tbody>${issueCards}</tbody></table>

<h2>非通过矩阵行（${matrix.rows.filter(r => r.status !== 'pass').length}）</h2>
<table id="t-rows"><thead><tr><th>sceneId</th><th>viewport</th><th>renderMode</th><th>检查</th><th>状态</th><th>自动标记</th><th>实际</th><th>截图</th></tr></thead><tbody>${rowCards}</tbody></table>

<h2>覆盖率</h2>
<div class="kpis">
  <div class="kpi"><b>${cov.rowsByStatus.pass ?? 0}</b><span>pass 行</span></div>
  <div class="kpi"><b>${cov.rowsByStatus.fail ?? 0}</b><span>fail 行</span></div>
  <div class="kpi"><b>${cov.rowsByStatus.warn ?? 0}</b><span>warn 行</span></div>
  <div class="kpi"><b>${cov.rowsByStatus['not-audited'] ?? 0}</b><span>未审计行</span></div>
  <div class="kpi"><b>${cov.fallbackPass}/${cov.checks.fallback}</b><span>3D 回退通过</span></div>
</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:18px">
<div><h3>按教材分册</h3><table><thead><tr><th>分册</th><th>场景</th><th>已采集</th><th>精讲</th><th>问题</th></tr></thead><tbody>${domainRows}</tbody></table></div>
<div><h3>交互检查覆盖（场景数）</h3><table><thead><tr><th>检查项</th><th>已执行</th></tr></thead><tbody>${checkRows}</tbody></table></div>
</div>
<div class="note"><b>方法</b>：每个场景在 320×640 / 390×844 / 768×1024 / 1366×768 / 1440×900 / 1920×1080 六档视口下分别采集 3D 器材与 2D 板书整屏截图，并做像素统计（背景占比、ink 覆盖率、饱和度、边缘密度、主色）与 DOM 几何检查（滚动裁剪后的文字包围盒两两重叠、越界、裁切）。交互检查在 1440×900 下执行播放/暂停/重置/单步/时间轴 60%/首个参数 30% 与极值/数据抽屉/浅色主题；3D 回退通过拦截 rig bundle 强制加载失败验证。截图目录 <code>shots/&lt;sceneId&gt;/</code>。</div>
<div class="note"><b>限制</b>：截图在 headless Chrome + SwiftShader 下生成，彩色 emoji 图标（➕➖🎯）在无彩色字体的环境中显示为单色细线，属环境差异未计入缺陷；2D 板书画布固定 2:1、舞台下方留白为 <code>styles.css:2158-2168</code> 记录的既有取舍；物理数值正确性以引擎独立求解比对为限，不替代 <code>physics-core</code> 单测。</div>
<p class="muted">截图均为相对路径，直接在文件系统打开本 HTML 即可查看。</p>
</div>
<script>
const t=document.getElementById('t-issues'),rows=[...t.tBodies[0].rows];
const fs=document.getElementById('f-sev'),fd=document.getElementById('f-domain'),fq=document.getElementById('f-q');
function apply(){const s=fs.value,d=fd.value,q=fq.value.trim().toLowerCase();
 rows.forEach(r=>{const ok=(!s||r.dataset.sev===s)&&(!d||r.dataset.domain===d)&&(!q||r.textContent.toLowerCase().includes(q));r.style.display=ok?'':'none';});}
fs.onchange=apply;fd.onchange=apply;fq.oninput=apply;
document.querySelectorAll('#t-rows th').forEach((th,i)=>{th.onclick=()=>{const tb=document.querySelector('#t-rows tbody');const rs=[...tb.rows];const dir=th.dataset.dir==='asc'?-1:1;th.dataset.dir=dir===1?'asc':'desc';rs.sort((a,b)=>(a.cells[i].textContent.trim()>b.cells[i].textContent.trim()?1:-1)*dir);rs.forEach(r=>tb.appendChild(r));};});
</script>
</body></html>`;
fs.writeFileSync(path.join(OUT, 'report.html'), html);
console.log('report.html written', html.length, 'bytes; issues', issues.count);
