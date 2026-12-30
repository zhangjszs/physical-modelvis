// 独立复算：积分器收敛阶、抛体机器精度、SolverUnavailableError
const core = require('/tmp/wp07/inc1/physics-core/dist/index.js');
const problems = JSON.parse(require('fs').readFileSync('/tmp/wp07/problems.json', 'utf8'));
const byId = Object.fromEntries(problems.map(p => [p.id, p.problem]));

const maxErr = (a, b) => {
    let m = 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        m = Math.max(m, Math.abs(a[i].position.x - b[i].position.x), Math.abs(a[i].position.y - b[i].position.y));
    }
    return m;
};

console.log('=== 1) 积分器单元级收敛阶（简谐 x″=-ω²x，解析解已知）');
const omega = 2 * Math.PI; // 1 Hz
const exact = t => ({ x: Math.cos(omega * t), v: -omega * Math.sin(omega * t) });
for (const kind of ['euler', 'rk4']) {
    let prev = null;
    const rows = [];
    for (const substeps of [1, 2, 4, 8, 16, 32]) {
        const dt = 0.02; // 输出节拍
        const samples = 50;
        const traj = core.integrateOde({
            initial: { t: 0, position: { x: 1, y: 0 }, velocity: { x: 0, y: 0 } },
            acceleration: s => ({ x: -omega * omega * s.position.x, y: 0 }),
            samples,
            dt,
            substeps,
            step: kind === 'euler' ? core.eulerStep : core.rk4Step
        });
        const last = traj[traj.length - 1];
        const e = Math.abs(last.position.x - exact(last.t).x);
        rows.push({ substeps, e });
        if (prev) rows[rows.length - 1].order = Math.log2(prev / e);
        prev = e;
    }
    console.log(kind, rows.map(r => `sub=${r.substeps} err=${r.e.toExponential(3)}${r.order ? ` 阶≈${r.order.toFixed(2)}` : ''}`).join('\n     '));
}

console.log('\n=== 2) 弹簧振子（API 级）：solveProblem(...,{solver}) 对解析解');
for (const kind of ['euler', 'rk4']) {
    let prev = null;
    for (const substeps of [1, 2, 4, 8, 16]) {
        const native = core.solveProblem(byId['spring']).trajectories[0];
        const alt = core.solveProblem(byId['spring'], { solver: kind, substeps }).trajectories[0];
        const e = maxErr(native, alt);
        console.log(`  ${kind} sub=${substeps} maxPosErr=${e.toExponential(3)}` + (prev ? ` 阶≈${Math.log2(prev / e).toFixed(2)}` : ''));
        prev = e;
    }
}

console.log('\n=== 3) 抛体：RK4 vs 解析解');
const pNative = core.solveProblem(byId['projectile']).trajectories[0];
for (const substeps of [1, 2]) {
    const rk = core.solveProblem(byId['projectile'], { solver: 'rk4', substeps }).trajectories[0];
    let m = 0, mt = 0;
    for (let i = 0; i < Math.min(pNative.length, rk.length); i++) {
        m = Math.max(m, Math.abs(pNative[i].position.x - rk[i].position.x), Math.abs(pNative[i].position.y - rk[i].position.y));
        mt = Math.max(mt, Math.abs(pNative[i].t - rk[i].t));
    }
    console.log(`  rk4 sub=${substeps} 点数 native=${pNative.length} rk4=${rk.length} maxPosErr=${m.toExponential(3)} maxTErr=${mt.toExponential(3)}`);
}
const pe = Math.max(...pNative.map(pt => Math.abs(pt.position.y)));
console.log('  位移量级 |y|max =', pe.toExponential(3), '→ 相对误差 ≈', (1e-15 / pe));

console.log('\n=== 4) 匀速直线：euler/rk4 应精确');
for (const kind of ['euler', 'rk4']) {
    const nat = core.solveProblem(byId['air-track']).trajectories[0];
    const alt = core.solveProblem(byId['air-track'], { solver: kind }).trajectories[0];
    console.log(`  ${kind} maxPosErr=${maxErr(nat, alt).toExponential(3)}`);
}

console.log('\n=== 5) 不支持的算法必须抛 SolverUnavailableError');
const cases = [
    ['circuit', 'euler'],
    ['circuit', 'rk4'],
    ['projectile', 'boris'],
    ['projectile', 'symplectic'],
    ['vertical-circle', 'analytical'],
    ['em-combined-field', 'rk4'],
    ['projectile', 'bogus']
];
for (const [id, kind] of cases) {
    try {
        core.solveProblem(byId[id], { solver: kind });
        console.log(`  ${id} + ${kind}: 未抛错（缺陷）`);
    } catch (e) {
        // 从 dist 里取构造器名
        console.log(`  ${id} + ${kind}: ${e.name} / code=${e.code} / ${String(e.message).slice(0, 90)}`);
    }
}

console.log('\n=== 6) 默认路径不受 options 缺失影响 + 路由查询');
console.log('  resolveSolveRoute(spring) =', JSON.stringify(core.resolveSolveRoute(byId['spring'])));
console.log('  resolveSolveRoute(spring,{solver:rk4}) =', JSON.stringify(core.resolveSolveRoute(byId['spring'], { solver: 'rk4' })));
