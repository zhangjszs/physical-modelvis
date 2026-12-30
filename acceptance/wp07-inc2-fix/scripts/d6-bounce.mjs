// 说明：脚本读取 dist/index.js，默认路径为已应用 wp07-inc2-fix 补丁的检出；换目录时改下一行的 ROOT 即可。
const ROOT = process.env.REPO ?? '/tmp/fix2';
const { FREE_LAB_CONFIG_CODEC: CODEC, runFreeLab } = await import(`${ROOT}/physics-core/dist/index.js`);
const base = {
    bodies: [{ id: 'ball', mass: 1, radius: 0.2, position: { x: 0, y: 5 }, velocity: { x: 0, y: 0 } }],
    springs: [], constraints: [],
    environment: { gravity: { enabled: true, value: 9.8 }, damping: { enabled: false, coefficient: 0 }, ground: { enabled: true, y: 0, friction: 0, restitution: 1 } },
    collisions: { enabled: false, restitution: 0 },
    time: { duration: 4, sampleCount: 400 }
};
const c = CODEC.normalize(base);
const E0 = 1 * 9.8 * 5;
console.log('E0(手算) =', E0);
const rows = [];
for (const solver of ['euler', 'rk4']) {
    for (const sub of [1, 2, 4, 8, 16]) {
        const r = runFreeLab(c, { solver, substeps: sub, timestamp: '1970-01-01T00:00:00.000Z' });
        const ev = r.events.filter(e => e.kind === 'ground-contact').length;
        const E = r.tracks[0].points.map(p => p.kineticEnergy + p.potentialEnergy);
        let inc = 0; for (let i = 1; i < E.length; i++) if (E[i] > E[i - 1]) inc++;
        rows.push({ solver, sub, drift: r.diagnostics.energy.maxDrift, fin: r.diagnostics.energy.final, conserved: r.diagnostics.conservedQuantities[0].conserved, ev, inc, warn: r.diagnostics.warnings.length > 0 });
    }
}
for (const x of rows) console.log(`${x.solver.padEnd(5)} sub=${String(x.sub).padStart(2)} drift=${x.drift.toExponential(4)} 末=${x.fin.toExponential(6)} conserved=${x.conserved} 触地=${x.ev} 内部上升点=${x.inc} 有告警=${x.warn}`);
const rk = rows.filter(x => x.solver === 'rk4').map(x => x.drift);
const eu = rows.filter(x => x.solver === 'euler').map(x => x.drift);
const mono = a => a.every((v, i) => i === 0 || v < a[i - 1]);
console.log('rk4 漂移单调?', mono(rk), '  euler 漂移单调?', mono(eu));
const coarse = rows.find(x => x.solver === 'euler' && x.sub === 1).fin;
console.log('euler 最粗档 |末-E0|/E0 =', (Math.abs(coarse - E0) / E0 * 100).toFixed(3) + '%');
