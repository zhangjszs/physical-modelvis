/**
 * 生成 audit-wp01/shots.html —— 全部场景截图索引（每场景 6 档视口 × 2 渲染模式 + 交互/主题/回退证据图）。
 * 只读 shots/ 目录与 data/scenes/*.json，便于人工逐场景核对截图是否齐全。
 * 用法: node audit-wp01/tools/shots-index.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = '/workspace/physical-modelvis-pcthajmo/audit-wp01';
const VIEWPORTS = ['320x640', '390x844', '768x1024', '1366x768', '1440x900', '1920x1080'];
const catalog = JSON.parse(fs.readFileSync(path.join(OUT, 'data/catalog.json'), 'utf8'));
const issues = fs.existsSync(path.join(OUT, 'issues.json'))
    ? JSON.parse(fs.readFileSync(path.join(OUT, 'issues.json'), 'utf8')).issues
    : [];
const issueByScene = new Map();
for (const i of issues) {
    if (!issueByScene.has(i.sceneId)) issueByScene.set(i.sceneId, []);
    issueByScene.get(i.sceneId).push(i);
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const exists = p => fs.existsSync(path.join(OUT, p));

const cards = catalog.scenes
    .map(sc => {
        const dir = path.join(OUT, 'shots', sc.id);
        if (!fs.existsSync(dir)) return '';
        const grid = ['3d', '2d']
            .map(mode =>
                VIEWPORTS.map(vp => {
                    const rel = `shots/${sc.id}/${mode}_${vp}.jpg`;
                    return exists(rel)
                        ? `<a href="${rel}" target="_blank" title="${mode} ${vp}"><img loading="lazy" src="${rel}" alt="${sc.id} ${mode} ${vp}"><span>${mode} ${vp}</span></a>`
                        : `<i class="miss">缺 ${mode} ${vp}</i>`;
                }).join('')
            )
            .join('');
        const extraFiles = fs
            .readdirSync(dir)
            .filter(f => !/^(3d|2d)_(320x640|390x844|768x1024|1366x768|1440x900|1920x1080)\.jpg$/.test(f))
            .sort()
            .map(f => `<a class="sm" href="shots/${sc.id}/${f}" target="_blank">${esc(f)}</a>`)
            .join('');
        const iss = (issueByScene.get(sc.id) ?? [])
            .map(i => `<li><b>${esc(i.category)}</b>（${esc(i.severity)}）${esc(String(i.actual).slice(0, 120))}</li>`)
            .join('');
        return `<section id="${esc(sc.id)}">
  <h3>${esc(sc.name)} <code>${esc(sc.id)}</code> <span class="muted">model=${esc(sc.model)}${sc.hasRig ? '' : ' · 无 3D rig'}</span></h3>
  ${iss ? `<ul class="iss">${iss}</ul>` : ''}
  <div class="grid">${grid}</div>
  <div class="extra">${extraFiles}</div>
</section>`;
    })
    .join('\n');

const nav = catalog.scenes.map(sc => `<a href="#${esc(sc.id)}">${esc(sc.name)}</a>`).join(' ');

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>WP01 截图索引</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;background:#0b1020;color:#e2e8f0;font:14px/1.5 -apple-system,"Segoe UI","Noto Sans CJK SC",sans-serif}
header{padding:20px 24px} h1{font-size:20px;margin:0 0 6px}
.muted{color:#8fa3bf;font-size:12px}
nav{padding:8px 24px 12px;border-bottom:1px solid #22304a;max-height:180px;overflow:auto}
nav a{color:#7dd3fc;text-decoration:none;font-size:12px;white-space:nowrap}
section{padding:14px 24px;border-bottom:1px solid #1b2740}
h3{font-size:15px;margin:0 0 8px} code{background:#0f172a;padding:1px 5px;border-radius:4px;font-size:12px}
.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.grid a{display:block;position:relative;text-decoration:none;color:#8fa3bf}
.grid img{width:100%;display:block;border:1px solid #22304a;border-radius:4px;background:#111a2e}
.grid span{position:absolute;left:3px;top:3px;background:#000a;color:#cbd5e1;font-size:10px;padding:0 4px;border-radius:3px}
.miss{display:block;border:1px dashed #7f1d1d;color:#fca5a5;font-size:11px;padding:18px 4px;text-align:center;border-radius:4px}
.extra{margin-top:6px;display:flex;gap:8px;flex-wrap:wrap}
.extra a{color:#93c5fd;font-size:11px;text-decoration:none;border:1px solid #22304a;border-radius:4px;padding:1px 6px}
.iss{margin:4px 0 8px;padding-left:18px;color:#fdba74;font-size:12px}
</style></head><body>
<header><h1>WP01 全量实验审计 — 截图索引</h1>
<div class="muted">${catalog.scenes.length} 个场景 · 每场景 3D/2D × 六档视口 · 点击缩略图查看原尺寸 · 基线 <code>${esc(catalog.commit)}</code></div></header>
<nav>${nav}</nav>
${cards}
</body></html>`;
fs.writeFileSync(path.join(OUT, 'shots.html'), html);
console.log('shots.html written', (html.length / 1024).toFixed(0) + 'KB');
