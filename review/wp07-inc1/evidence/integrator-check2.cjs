const core = require('/tmp/wp07/inc1/physics-core/dist/index.js');
const problems = JSON.parse(require('fs').readFileSync('/tmp/wp07/problems.json', 'utf8'));
const byId = Object.fromEntries(problems.map(p => [p.id, p.problem]));

console.log('=== 抛体：按时刻对齐后比较 RK4 与解析解');
const native = core.solveProblem(byId['projectile']).trajectories[0];
const rk = core.solveProblem(byId['projectile'], { solver: 'rk4' }).trajectories[0];
const body = byId['projectile'].bodies[0];
const g = byId['projectile'].environment?.gravity?.value ?? 9.8;
const analytic = t => ({
    x: body.position.x + body.velocity.x * t,
    y: body.position.y + body.velocity.y * t - 0.5 * g * t * t
});
let maxErr = 0, maxRel = 0, at = -1;
for (let i = 0; i < rk.length; i++) {
    const e = analytic(rk[i].t);
    const err = Math.hypot(rk[i].position.x - e.x, rk[i].position.y - e.y);
    if (err > maxErr) { maxErr = err; at = i; }
    maxRel = Math.max(maxRel, err / Math.max(1, Math.hypot(e.x, e.y)));
}
console.log(`  RK4 vs 解析（同一 t）：maxAbsErr=${maxErr.toExponential(3)} m @i=${at} 相对=${maxRel.toExponential(3)}`);
console.log(`  说明：native 轨迹按 tLand 重缩放采样（dt=${(native[1].t - native[0].t).toExponential(6)}），RK4 轨迹按 duration/samples 采样（dt=${(rk[1].t - rk[0].t).toExponential(6)}），两网格错位`);
const dx = Math.abs(analytic(rk[rk.length - 1].t).y - rk[rk.length - 1].position.y);
console.log(`  末点（可落在落地判据前后）差异 y=${dx.toExponential(3)}，落地判据 stop: y<groundY`);

console.log('\n=== 匀速直线：逐点差（按 t 对齐）');
const natU = core.solveProblem(byId['air-track']).trajectories[0];
const eulU = core.solveProblem(byId['air-track'], { solver: 'euler' }).trajectories[0];
let maxDU = 0;
for (let i = 0; i < Math.min(natU.length, eulU.length); i++) {
    maxDU = Math.max(maxDU, Math.abs(natU[i].t - eulU[i].t), Math.abs(natU[i].position.x - eulU[i].position.x), Math.abs(natU[i].position.y - eulU[i].position.y));
}
console.log(`  maxAbsDiff=${maxDU.toExponential(3)}  n=${natU.length}/${eulU.length}`);

console.log('\n=== SolverUnavailableError 边界（修正场景 id）');
for (const [id, kind] of [['em-combined', 'rk4'], ['em-combined', 'euler'], ['em-combined', 'analytical'], ['em-combined', 'boris'], ['vertical-circle', 'euler'], ['spring', 'adaptive'], ['spring', 'verlet'], ['brownian-motion', 'rk4'], ['decay-statistics', 'euler']]) {
    try {
        const r = core.solveProblem(byId[id], { solver: kind });
        console.log(`  ${id} + ${kind}: 允许（solver=${r.meta.solver}, traj=${r.trajectories[0].length}, warnings=${r.warnings.length}）`);
    } catch (e) {
        console.log(`  ${id} + ${kind}: ${e.name} / ${String(e.message).slice(0, 110)}`);
    }
}

console.log('\n=== 切换积分器后 meta.solver 与 warnings');
const s = core.solveProblem(byId['spring'], { solver: 'rk4' });
console.log('  meta.solver =', s.meta.solver, '| warning:', s.warnings.at(-1)?.slice(0, 80));
const s2 = core.solveProblem(byId['spring']);
console.log('  默认路径 warnings =', s2.warnings.length, 'meta.solver =', s2.meta.solver);
console.log('  切换后图表是否仍为解析参考：', JSON.stringify(s.charts.xt?.points?.length ?? null), 'vs 默认', JSON.stringify(s2.charts.xt?.points?.length ?? null));
