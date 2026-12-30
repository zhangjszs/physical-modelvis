#!/usr/bin/env node
/**
 * WP08 — 把 perf-baseline.json / perf-extension.json 渲染成报告用 Markdown 表格。
 * 用法: node tools/perf-tables.cjs > tables.md
 */
const fs = require('node:fs');
const P = process.env.PERF_JSON ?? '/tmp/wp08-evidence/perf-baseline.json';
const E = process.env.PERF_EXT ?? '/tmp/wp08-evidence/perf-extension.json';
const p = JSON.parse(fs.readFileSync(P, 'utf8'));
const ext = fs.existsSync(E) ? JSON.parse(fs.readFileSync(E, 'utf8')) : {};
const f = n => (n == null ? '—' : String(n));

const out = [];
out.push('### 首屏加载（生产 preview，n=5 全新 context + 3 次暖缓存重载）\n');
out.push('| 指标 | P50 | P95 | P99 | max | 说明 |');
out.push('| --- | --- | --- | --- | --- | --- |');
const l = p.firstLoad;
out.push(`| 舞台首帧可见 (ms) | ${f(l.stageVisibleMs.p50)} | ${f(l.stageVisibleMs.p95)} | ${f(l.stageVisibleMs.p99)} | ${f(l.stageVisibleMs.max)} | 导航开始 → \`.stage-viewport canvas\` 可见 + 2 rAF |`);
out.push(`| 暖缓存重载 (ms) | ${f(l.warmReloadMs.p50)} | ${f(l.warmReloadMs.p95)} | ${f(l.warmReloadMs.p99)} | ${f(l.warmReloadMs.max)} | 同一 context 复访 |`);
out.push('');
out.push('| run | 禁缓存 | 舞台首帧 ms | TTFB ms | DOMContentLoaded ms | loadEventEnd ms | LCP ms | 挂载前资源 kB |');
out.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
for (const r of l.runs) {
    out.push(`| ${r.run} | ${r.coldCache ? '是' : '否'} | ${r.stageVisibleMs} | ${r.ttfb} | ${r.domContentLoaded} | ${r.loadEventEnd} | ${f(r.lcp)} | ${r.premountKb} |`);
}
out.push('');
out.push('**挂载前已加载资源明细（run 1，gzip）**\n');
out.push('| 文件 | kB |');
out.push('| --- | --- |');
for (const r of l.premountBreakdown) out.push(`| \`${r.file}\` | ${r.kb} |`);
out.push(`| **合计** | **${l.premountKb}** |`);
out.push('');

out.push('### 场景切换（100 次，目录点击 → 激活项匹配 + 2 rAF）\n');
const s = p.sceneSwitch;
out.push('| 指标 | P50 | P90 | P95 | P99 | max | 预算 | 超限 |');
out.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
out.push(`| 切换耗时 ms | ${f(s.ms.p50)} | ${f(s.ms.p90)} | ${f(s.ms.p95)} | ${f(s.ms.p99)} | ${f(s.ms.max)} | ${s.budgetMs} (nightly) | ${s.breaches.length} |`);
out.push(`\n- 就绪失败: ${s.readyMisses}；问题: ${s.problems.length ? s.problems.join('；') : '无'}`);
out.push(`- JS 堆: ${f(s.heap.baselineMB)} MB → ${f(s.heap.finalMB)} MB（Δ ${f(s.heap.deltaMB)} MB，预算 12 MB/nightly）`);
out.push('');
out.push('| 切场次数 | JS 堆 MB | live buffer | live texture | live program | live VAO | live FBO | context | draws 累计 | React 提交 |');
out.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const c of s.resourceCurve) {
    out.push(
        `| ${c.switches} | ${f(c.heapMB)} | ${c.liveBuffers} | ${c.liveTextures} | ${c.livePrograms} | ${c.liveVertexArrays} | ${c.liveFramebuffers} | ${c.contextsCreated}/${c.contextsLost} | ${c.drawsTotal} | ${c.reactCommits} |`
    );
}
out.push('');

out.push('### 首次 3D 初始化\n');
out.push('| 指标 | n | P50 | max | 说明 |');
out.push('| --- | --- | --- | --- | --- |');
out.push(
    `| 冷启动到 WebGL drawingBuffer>0 (ms) | ${p.first3d.coldStartTo3dMs.n} | ${f(p.first3d.coldStartTo3dMs.p50)} | ${f(p.first3d.coldStartTo3dMs.max)} | 含 three chunk 加载 + 上下文 + shader 编译 |`
);
out.push(
    `| 2D→3D 重挂载 (ms) | ${p.first3d.remount2dTo3dMs.n} | ${f(p.first3d.remount2dTo3dMs.p50)} | ${f(p.first3d.remount2dTo3dMs.max)} | StageRenderer 卸载销毁上下文后重建 |`
);
out.push('');

out.push('### 帧率 / 帧时 / 重渲染（每次采样 8 s 播放 + 3 s 暂停对照）\n');
out.push('| 场景 | 模式 | 播放 FPS | 帧 P50 | 帧 P95 | 帧 P99 | >50ms 帧占比 | 暂停 FPS | React 提交 | 组件重渲染(PerformedWork) | DOM 变更 | draw calls | 长任务数 | 长任务总时长 ms | JS 堆前后 MB |');
out.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
for (const r of p.fps.rows) {
    const w = r.framesPlayback;
    out.push(
        `| ${r.label} | ${r.mode} | ${w.fps} | ${w.p50} | ${w.p95} | ${w.p99} | ${(w.longFramesRatio * 100).toFixed(0)}% | ${r.framesIdle.fps} | ${r.reactCommitsDuringPlayback} | ${r.reactPerformedWorkDuringPlayback} | ${r.domMutationsDuringPlayback} | ${r.drawsDuringPlayback} | ${r.longTasksDuringPlayback} | ${r.longTaskMsDuringPlayback} | ${r.heapMB.before}→${r.heapMB.after} |`
    );
}
out.push('');

const x300 = ext.switch300 ?? p.switch300;
if (x300) {
    const x = x300;
    out.push('### 300 次切场（资源趋势复核）\n');
    out.push('| 指标 | 值 |');
    out.push('| --- | --- |');
    out.push(`| 切换次数 | ${x.count} |`);
    out.push(`| 切换耗时 P50/P95/max (ms) | ${x.ms.p50} / ${x.ms.p95} / ${x.ms.max} |`);
    out.push(`| JS 堆 起止 (MB) | ${x.heapStart} → ${x.heapEnd} |`);
    out.push(`| live FBO 起止/峰值 | ${x.fboStart} → ${x.fboEnd}（峰值 ${x.fboPeak}） |`);
    out.push(`| live texture 起止/峰值 | ${x.texStart} → ${x.texEnd}（峰值 ${x.texPeak}） |`);
    out.push(`| live buffer 起止/峰值 | ${x.bufStart} → ${x.bufEnd}（峰值 ${x.bufPeak}） |`);
    out.push(`| context 创建/丢失 | ${x.contexts} / ${x.contextsLost} |`);
    out.push('');
    out.push('| 切场次数 | JS 堆 MB | buffer | texture | program | VAO | FBO |');
    out.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const c of x.curve) out.push(`| ${c.switches} | ${f(c.heapMB)} | ${c.buffers} | ${c.textures} | ${c.programs} | ${c.vertexArrays} | ${c.framebuffers} |`);
    out.push('');
}

if (p.soak) {
    const k = p.soak;
    out.push(`### ${k.minutes} 分钟连续运行（${k.scene}，全程播放）\n`);
    out.push('| 指标 | 值 |');
    out.push('| --- | --- |');
    out.push(`| 采样次数 | ${k.samples.length} |`);
    out.push(`| JS 堆 起止 (MB) | ${k.samples[0].heapMB} → ${k.samples[k.samples.length - 1].heapMB} |`);
    out.push(`| JS 堆漂移 / 斜率 | ${f(k.heapDriftMB)} MB / ${f(k.heapSlopeMBPerMin)} MB·min⁻¹ |`);
    out.push(`| FPS 首末 | ${f(k.fpsFirst)} → ${f(k.fpsLast)} |`);
    out.push(`| 页面错误 | ${k.errors.length} |`);
    out.push('');
    out.push('| 分钟 | JS 堆 MB | live buffer | live texture | live program | context | 长任务累计 | FPS | 帧 P95 ms |');
    out.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const c of k.samples) {
        out.push(`| ${c.atMin} | ${f(c.heapMB)} | ${c.liveBuffers} | ${c.liveTextures} | ${c.livePrograms} | ${c.contexts} | ${c.longTasks} | ${c.fps} | ${c.p95} |`);
    }
    if (k.errors.length) {
        out.push('\n**页面错误原文**\n');
        for (const e of k.errors.slice(0, 20)) out.push(`- \`${e}\``);
    }
    out.push('');
}
console.log(out.join('\n'));
